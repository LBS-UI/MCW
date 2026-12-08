/**
 * Movie Booth Selections — Cloudflare Worker + D1 starter
 *
 * Required bindings/secrets:
 *   D1 binding: DB
 *   Secret: ADMIN_USERNAME
 *   Secret: ADMIN_PASSWORD   (use a long unique password)
 *   Secret: ADMIN_SESSION_SECRET (32+ random bytes; keep private)
 *
 * IMPORTANT:
 * - Merge these routes into your existing Worker if it also serves other APIs.
 * - Configure same-origin routing so /api/* reaches this Worker.
 * - Test in a staging D1 database before production.
 */
const MAX_PER_MOVIE = 30;
const COOKIE_NAME = "__Host-movie_admin";
const SESSION_SECONDS = 8 * 60 * 60;

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}
function fail(message, status = 400) { return json({ error: message }, status); }
function cookieValue(request, name) {
  const raw = request.headers.get("Cookie") || "";
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i >= 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}
function b64url(bytes) {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
function unb64url(value) {
  const s = value.replaceAll("-", "+").replaceAll("_", "/");
  const padded = s + "=".repeat((4 - s.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}
async function hmacKey(secret) {
  return crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
async function signSession(payload, secret) {
  const body = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await hmacKey(secret);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)));
  return body + "." + b64url(sig);
}
async function verifySession(token, secret) {
  if (!token || !secret) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  try {
    const key = await hmacKey(secret);
    const valid = await crypto.subtle.verify("HMAC", key, unb64url(parts[1]), new TextEncoder().encode(parts[0]));
    if (!valid) return null;
    const payload = JSON.parse(new TextDecoder().decode(unb64url(parts[0])));
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000) || !payload.sub) return null;
    return payload;
  } catch { return null; }
}
async function requireAdmin(request, env) {
  const token = cookieValue(request, COOKIE_NAME);
  return verifySession(token, env.ADMIN_SESSION_SECRET);
}
function cookieHeader(value, maxAge) {
  return `${COOKIE_NAME}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}
function clearCookie() { return `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`; }
function validKey(s, max = 80) { return typeof s === "string" && s.length > 0 && s.length <= max && /^[a-zA-Z0-9_-]+$/.test(s); }
function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}
function asPublicTicket(row) {
  return {
    code: row.code, title: row.title, show_date: row.show_date, show_time: row.show_time,
    qty: row.qty, ticket_type: row.ticket_type, total: row.total, created_at: row.created_at
  };
}
async function audit(env, actor, action, row, details = null) {
  await env.DB.prepare(
    "INSERT INTO admin_audit_log (actor, action, ticket_id, ticket_code, details) VALUES (?, ?, ?, ?, ?)"
  ).bind(actor, action, row?.id ?? null, row?.code ?? null, details ? JSON.stringify(details) : null).run();
}

async function handle(request, env) {
  if (!env.DB) return fail("D1 binding DB is not configured.", 500);
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  // Admin login / logout / session status
  if (path === "/api/admin/session" && method === "GET") {
    const session = await requireAdmin(request, env);
    return json({ authenticated: !!session, username: session?.sub || null });
  }
  if (path === "/api/admin/login" && method === "POST") {
    if (!env.ADMIN_USERNAME || !env.ADMIN_PASSWORD || !env.ADMIN_SESSION_SECRET) {
      return fail("Admin secrets are not configured.", 500);
    }
    const body = await request.json().catch(() => null);
    if (!body || typeof body.username !== "string" || typeof body.password !== "string") {
      return fail("Enter username and password.", 400);
    }
    // Constant-time comparison is not guaranteed by JS string equality. Keep secrets strong,
    // rate-limit this route at Cloudflare, and consider Cloudflare Access for extra protection.
    if (body.username !== env.ADMIN_USERNAME || body.password !== env.ADMIN_PASSWORD) {
      return fail("Invalid username or password.", 401);
    }
    const token = await signSession({
      sub: env.ADMIN_USERNAME,
      exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS,
      nonce: b64url(crypto.getRandomValues(new Uint8Array(16))),
    }, env.ADMIN_SESSION_SECRET);
    return json({ ok: true, username: env.ADMIN_USERNAME }, 200, {
      "Set-Cookie": cookieHeader(token, SESSION_SECONDS),
    });
  }
  if (path === "/api/admin/logout" && method === "POST") {
    return json({ ok: true }, 200, { "Set-Cookie": clearCookie() });
  }

  // Public ticket lookup: deleted tickets are intentionally not verifiable.
  const ticketMatch = path.match(/^\/api\/tickets\/([A-Fa-f0-9]{16})$/);
  if (ticketMatch && method === "GET") {
    const row = await env.DB.prepare(
      "SELECT code, title, show_date, show_time, qty, ticket_type, total, created_at FROM tickets WHERE code = ? AND deleted_at IS NULL"
    ).bind(ticketMatch[1].toUpperCase()).first();
    return row ? json({ ticket: asPublicTicket(row) }) : json({ ticket: null }, 404);
  }

  if (path === "/api/tickets/stock" && method === "GET") {
    const { results = [] } = await env.DB.prepare(
      "SELECT day_key || ':' || movie_id AS stock_key, sold FROM ticket_inventory"
    ).all();
    const sold = {};
    for (const row of results) sold[row.stock_key] = row.sold;
    return json({ sold });
  }

  if (path === "/api/tickets" && method === "POST") {
    const body = await request.json().catch(() => null);
    if (!body) return fail("Invalid JSON body.");
    const day = body.day;
    const movieId = String(body.movieId ?? "");
    const title = String(body.title ?? "").trim();
    const showDate = String(body.date ?? "");
    const showTime = String(body.time ?? "").trim();
    const qty = Number(body.qty);
    const type = String(body.type ?? "");
    const total = Number(body.total);
    const price = type === "Standard" ? 30 : type === "Snack Pack" ? 40 : null;

    if (!validKey(day, 32) || !validKey(movieId, 32)) return fail("Invalid day or movie ID.");
    if (!title || title.length > 180 || !showTime || showTime.length > 80) return fail("Invalid movie or showtime.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(showDate)) return fail("Invalid show date.");
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_PER_MOVIE) return fail("Invalid ticket quantity.");
    if (price === null || total !== price * qty) return fail("Ticket price does not match the selected ticket type.");

    const code = newCode();
    const statements = [
      env.DB.prepare("INSERT OR IGNORE INTO ticket_inventory (day_key, movie_id, sold) VALUES (?, ?, 0)").bind(day, movieId),
      env.DB.prepare("UPDATE ticket_inventory SET sold = sold + ? WHERE day_key = ? AND movie_id = ? AND sold + ? <= ?")
        .bind(qty, day, movieId, qty, MAX_PER_MOVIE),
      // changes() refers to the immediately preceding UPDATE. If capacity was exceeded, no ticket is inserted.
      env.DB.prepare(`INSERT INTO tickets
        (code, day_key, movie_id, title, show_date, show_time, qty, ticket_type, total)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE changes() = 1`)
        .bind(code, day, movieId, title, showDate, showTime, qty, type, total),
    ];
    await env.DB.batch(statements);
    const saved = await env.DB.prepare("SELECT code FROM tickets WHERE code = ?").bind(code).first();
    if (!saved) return fail("Not enough seats remain for this movie.", 409);
    return json({ code: saved.code });
  }

  // Admin-only API below this point.
  if (path.startsWith("/api/admin/")) {
    const session = await requireAdmin(request, env);
    if (!session) return fail("Admin login required.", 401);

    if (path === "/api/admin/tickets" && method === "GET") {
      const view = url.searchParams.get("view") === "trash" ? "trash" : "active";
      const where = view === "trash" ? "deleted_at IS NOT NULL" : "deleted_at IS NULL";
      const { results = [] } = await env.DB.prepare(
        `SELECT id, code, day_key, movie_id, title, show_date, show_time, qty, ticket_type, total, created_at, deleted_at, deleted_by
         FROM tickets WHERE ${where} ORDER BY created_at DESC LIMIT 500`
      ).all();
      return json({ tickets: results, view, limit: 500 });
    }

    const actionMatch = path.match(/^\/api\/admin\/tickets\/(\d+)\/(delete|restore)$/);
    if (actionMatch && method === "POST") {
      const id = Number(actionMatch[1]);
      const action = actionMatch[2];
      const before = await env.DB.prepare("SELECT * FROM tickets WHERE id = ?").bind(id).first();
      if (!before) return fail("Ticket record not found.", 404);

      if (action === "delete") {
        if (before.deleted_at) return fail("Ticket is already in the trash.", 409);
        await env.DB.batch([
          env.DB.prepare("UPDATE tickets SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), deleted_by = ? WHERE id = ? AND deleted_at IS NULL")
            .bind(session.sub, id),
          env.DB.prepare(`UPDATE ticket_inventory
            SET sold = MAX(0, sold - (SELECT qty FROM tickets WHERE id = ?))
            WHERE day_key = (SELECT day_key FROM tickets WHERE id = ?)
              AND movie_id = (SELECT movie_id FROM tickets WHERE id = ?)
              AND changes() = 1`).bind(id, id, id),
        ]);
        await audit(env, session.sub, "soft_delete", before);
        return json({ ok: true });
      }

      if (!before.deleted_at) return fail("Ticket is not in the trash.", 409);
      const restoreStatements = [
        env.DB.prepare(`UPDATE ticket_inventory
          SET sold = sold + (SELECT qty FROM tickets WHERE id = ?)
          WHERE day_key = (SELECT day_key FROM tickets WHERE id = ?)
            AND movie_id = (SELECT movie_id FROM tickets WHERE id = ?)
            AND sold + (SELECT qty FROM tickets WHERE id = ?) <= ?
            AND EXISTS (SELECT 1 FROM tickets WHERE id = ? AND deleted_at IS NOT NULL)`)
          .bind(id, id, id, id, MAX_PER_MOVIE, id),
        env.DB.prepare("UPDATE tickets SET deleted_at = NULL, deleted_by = NULL WHERE id = ? AND deleted_at IS NOT NULL AND changes() = 1").bind(id),
      ];
      await env.DB.batch(restoreStatements);
      const after = await env.DB.prepare("SELECT * FROM tickets WHERE id = ?").bind(id).first();
      if (after?.deleted_at) return fail("Cannot restore: there are not enough seats left for this movie.", 409);
      await audit(env, session.sub, "restore", after);
      return json({ ok: true });
    }

    if (path === "/api/admin/audit" && method === "GET") {
      const { results = [] } = await env.DB.prepare(
        "SELECT id, actor, action, ticket_id, ticket_code, created_at, details FROM admin_audit_log ORDER BY created_at DESC LIMIT 200"
      ).all();
      return json({ entries: results });
    }

    return fail("Admin endpoint not found.", 404);
  }

  // This endpoint replaces the old unsafe seat-reset behavior.
  if (path === "/api/tickets/reset") return fail("Seat reset is disabled. Manage individual records in the admin panel.", 410);

  return fail("Not found.", 404);
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (err) {
      console.error("Movie booth API error", err);
      return fail("Server error. No ticket should be issued unless the API confirms success.", 500);
    }
  },
};

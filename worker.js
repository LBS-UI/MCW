
// ==========================================
// MOVIE TICKET SYSTEM
// Replace the old ticket section with this.
// ==========================================

const TICKET_MOVIES = {
  "1101": { day: "dec10", title: "Your Name", time: "8:30 AM" },
  "1102": { day: "dec10", title: "The Iron Giant", time: "10:25 AM" },
  "1103": { day: "dec10", title: "Spider-Man: Brand New Day", time: "12:30 PM" },
  "1104": { day: "dec10", title: "Toy Story 5", time: "2:35 PM" },
  "1205": { day: "dec11", title: "The Wild Robot", time: "8:30 AM" },
  "1206": { day: "dec11", title: "Swapped", time: "10:20 AM" },
  "1207": { day: "dec11", title: "Wish Dragon", time: "1:00 PM" },
  "1208": { day: "dec11", title: "Spirited Away", time: "2:45 PM" }
};

async function ensureTicketTable(env) {
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS movie_tickets (
      code TEXT PRIMARY KEY,
      day_key TEXT NOT NULL,
      movie_id TEXT NOT NULL,
      title TEXT NOT NULL,
      show_date TEXT NOT NULL,
      show_time TEXT NOT NULL,
      qty INTEGER NOT NULL,
      ticket_type TEXT NOT NULL,
      total INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      deleted_at TEXT,
      deleted_by TEXT
    )
  `).run();

  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS movie_ticket_audit (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_code TEXT NOT NULL,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      created_at TEXT NOT NULL,
      detail TEXT
    )
  `).run();
}

async function ticketAudit(env, code, actor, action, detail) {
  await env.DB.prepare(
    `INSERT INTO movie_ticket_audit
    (ticket_code, actor, action, created_at, detail)
    VALUES (?, ?, ?, ?, ?)`
  ).bind(
    code,
    actor || "unknown",
    action,
    new Date().toISOString(),
    detail || ""
  ).run();
}

async function handleTickets(request, env, url) {
  if (!env.DB) {
    return json(503, { error: "D1 database is not bound" });
  }

  try {
    await ensureTicketTable(env);
    const path = url.pathname;

    // PUBLIC: Ticket stock
    if (path === "/api/tickets/stock") {
      if (request.method !== "GET") {
        return json(405, { error: "Method not allowed" });
      }

      const rows = await env.DB.prepare(`
        SELECT day_key, movie_id, SUM(qty) AS sold
        FROM movie_tickets
        WHERE deleted_at IS NULL
        GROUP BY day_key, movie_id
      `).all();

      const sold = {};
      (rows.results || []).forEach(row => {
        sold[row.day_key + ":" + row.movie_id] = Number(row.sold) || 0;
      });

      return json(200, { capacity: 30, sold });
    }

    // ADMIN: Reset active tickets.
    // This moves tickets to trash instead of permanently deleting them.
    if (path === "/api/tickets/reset") {
      if (request.method !== "POST") {
        return json(405, { error: "Method not allowed" });
      }

      const header = request.headers.get("Authorization") || "";
      const token = header.replace(/^Bearer\s+/i, "").trim();

      let actor = "Admin";

      if (env.ADMIN_TOKEN && token === env.ADMIN_TOKEN) {
        actor = "Booth Admin";
      } else {
        const admin = await requireAdmin(request, env);
        if (admin.error) {
          return json(401, { error: admin.error });
        }
        actor = admin.username;
      }

      const active = await env.DB.prepare(`
        SELECT code FROM movie_tickets
        WHERE deleted_at IS NULL
      `).all();

      const now = new Date().toISOString();

      await env.DB.prepare(`
        UPDATE movie_tickets
        SET deleted_at = ?, deleted_by = ?
        WHERE deleted_at IS NULL
      `).bind(now, actor).run();

      for (const ticket of active.results || []) {
        await ticketAudit(
          env,
          ticket.code,
          actor,
          "reset",
          "Ticket moved to trash by ticket reset"
        );
      }

      return json(200, {
        ok: true,
        reset: (active.results || []).length
      });
    }

    // ADMIN: Ticket management
    if (path.startsWith("/api/admin/tickets")) {
      const admin = await requireAdmin(request, env);
      if (admin.error) {
        return json(401, { error: admin.error });
      }

      if (path === "/api/admin/tickets" && request.method === "GET") {
        const view = url.searchParams.get("view") === "trash"
          ? "trash"
          : "active";

        const condition = view === "trash"
          ? "deleted_at IS NOT NULL"
          : "deleted_at IS NULL";

        const rows = await env.DB.prepare(`
          SELECT code, day_key, movie_id, title, show_date,
                 show_time, qty, ticket_type, total, created_at,
                 deleted_at, deleted_by
          FROM movie_tickets
          WHERE ${condition}
          ORDER BY created_at DESC
          LIMIT 500
        `).all();

        return json(200, {
          tickets: rows.results || [],
          view
        });
      }

      if (path === "/api/admin/tickets/audit" && request.method === "GET") {
        const rows = await env.DB.prepare(`
          SELECT ticket_code, actor, action, created_at, detail
          FROM movie_ticket_audit
          ORDER BY id DESC
          LIMIT 200
        `).all();

        return json(200, { audit: rows.results || [] });
      }

      const actionMatch = path.match(
        /^\/api\/admin\/tickets\/([^/]+)\/(delete|restore)$/
      );

      if (actionMatch && request.method === "POST") {
        const code = decodeURIComponent(actionMatch[1]);
        const action = actionMatch[2];

        const row = await env.DB.prepare(`
          SELECT code, day_key, movie_id, qty, deleted_at
          FROM movie_tickets
          WHERE code = ?
        `).bind(code).first();

        if (!row) {
          return json(404, { error: "Ticket not found" });
        }

        if (action === "delete") {
          if (row.deleted_at) {
            return json(200, { ok: true, alreadyDeleted: true });
          }

          await env.DB.prepare(`
            UPDATE movie_tickets
            SET deleted_at = ?, deleted_by = ?
            WHERE code = ? AND deleted_at IS NULL
          `).bind(new Date().toISOString(), admin.username, code).run();

          await ticketAudit(
            env, code, admin.username,
            "soft_delete",
            "Ticket moved to trash"
          );

          return json(200, { ok: true });
        }

        if (!row.deleted_at) {
          return json(200, { ok: true, alreadyActive: true });
        }

        const result = await env.DB.prepare(`
          UPDATE movie_tickets
          SET deleted_at = NULL, deleted_by = NULL
          WHERE code = ?
            AND deleted_at IS NOT NULL
            AND COALESCE((
              SELECT SUM(qty)
              FROM movie_tickets
              WHERE day_key = ?
                AND movie_id = ?
                AND deleted_at IS NULL
            ), 0) + qty <= 30
        `).bind(code, row.day_key, row.movie_id).run();

        if (!result.meta || result.meta.changes !== 1) {
          return json(409, {
            error: "Cannot restore: this show would exceed its 30-ticket capacity."
          });
        }

        await ticketAudit(
          env, code, admin.username,
          "restore",
          "Ticket restored"
        );

        return json(200, { ok: true });
      }

      return json(404, { error: "Unknown admin ticket route" });
    }

    // PUBLIC: Verify ticket
    const code = path.startsWith("/api/tickets/")
      ? decodeURIComponent(path.slice("/api/tickets/".length))
      : "";

    if (request.method === "GET" && code) {
      const row = await env.DB.prepare(`
        SELECT code, day_key, movie_id, title, show_date,
               show_time, qty, ticket_type, total, created_at
        FROM movie_tickets
        WHERE code = ? AND deleted_at IS NULL
      `).bind(code).first();

      if (!row) {
        return json(404, {
          error: "Ticket not found or no longer valid"
        });
      }

      return json(200, { ticket: row });
    }

    // PUBLIC: Create ticket
    if (path !== "/api/tickets" || request.method !== "POST") {
      return json(405, { error: "Method not allowed" });
    }

    const body = await request.json().catch(() => ({}));

    const day = String(body.day || "").trim();
    const movieId = String(body.movieId || "").trim();
    const qty = Number(body.qty);
    const type = String(body.type || "").toLowerCase();
    const date = String(body.date || "").trim().slice(0, 40);

    const movie = TICKET_MOVIES[movieId];

    if (!movie || movie.day !== day) {
      return json(400, { error: "Invalid movie or movie date" });
    }

    if (!date) {
      return json(400, { error: "Missing show date" });
    }

    if (!Number.isInteger(qty) || qty < 1 || qty > 30) {
      return json(400, {
        error: "Quantity must be between 1 and 30"
      });
    }

    if (!["standard", "snack"].includes(type)) {
      return json(400, { error: "Invalid ticket type" });
    }

    const ticketType = type === "snack" ? "Snack Pack" : "Standard";
    const price = type === "snack" ? 40 : 30;
    const total = qty * price;

    const ticketCode = "MMC-" +
      crypto.randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase();

    const result = await env.DB.prepare(`
      INSERT INTO movie_tickets
        (code, day_key, movie_id, title, show_date, show_time,
         qty, ticket_type, total, created_at, deleted_at, deleted_by)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL
      WHERE COALESCE((
        SELECT SUM(qty)
        FROM movie_tickets
        WHERE day_key = ?
          AND movie_id = ?
          AND deleted_at IS NULL
      ), 0) + ? <= 30
    `).bind(
      ticketCode,
      day,
      movieId,
      movie.title,
      date,
      movie.time,
      qty,
      ticketType,
      total,
      new Date().toISOString(),
      day,
      movieId,
      qty
    ).run();

    if (!result.meta || result.meta.changes !== 1) {
      return json(409, {
        error: "Not enough seats left for this show"
      });
    }

    await ticketAudit(
      env,
      ticketCode,
      "Public booking",
      "created",
      qty + " " + ticketType + " ticket(s)"
    );

    return json(201, {
      code: ticketCode,
      verify_url: "/movie.html?ticket=" + encodeURIComponent(ticketCode)
    });

  } catch (error) {
    console.error("Movie ticket API error:", error && error.message);
    return json(500, {
      error: "Ticket service failed. No ticket was issued."
    });
  }
}

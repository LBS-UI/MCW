# Movie Booth Selections — Cloudflare D1 upgrade starter

This bundle is a backend/API starter and frontend patch, not a deployed integration. It has not been connected to or tested against your existing Cloudflare Worker or D1 database.

## Files
- `schema.sql` — creates ticket, inventory, and admin audit tables.
- `worker.js` — example Worker routes for ticket reservation, stock, QR verification, private admin login, active records, trash, restore, and audit history.
- `admin.html` — simple black/yellow admin dashboard with login, active/trash views, restore, and audit history.
- `FRONTEND_PATCH.md` — precise changes to make in your existing movie HTML.

## Before deploying
1. Back up your current Worker code and D1 database.
2. Inspect your existing Worker. Merge these routes rather than replacing unrelated API routes.
3. Create/choose a D1 database and execute `schema.sql` against it.
4. Configure a Worker D1 binding named `DB`.
5. Set Worker secrets/variables:
   - `ADMIN_USERNAME`
   - `ADMIN_PASSWORD` (long, unique password; configure as a secret)
   - `ADMIN_SESSION_SECRET` (long random secret, at least 32 random bytes)
6. Make sure `/api/*` requests from the site reach this Worker and `/admin.html` is served from the same site origin. The session cookie is Secure, HttpOnly, SameSite=Strict.
7. Apply `FRONTEND_PATCH.md`.
8. Test in staging before using it with real users.

## API routes
Public:
- `POST /api/tickets` — reserve and save a ticket in D1; returns `{ "code": "..." }` only on success.
- `GET /api/tickets/stock` — returns `{ "sold": { "dec10:1101": 4 } }`.
- `GET /api/tickets/:code` — verifies active tickets; soft-deleted tickets are not returned.

Admin:
- `GET /api/admin/session`
- `POST /api/admin/login` with JSON `{ "username": "...", "password": "..." }`
- `POST /api/admin/logout`
- `GET /api/admin/tickets?view=active|trash`
- `POST /api/admin/tickets/:id/delete`
- `POST /api/admin/tickets/:id/restore`
- `GET /api/admin/audit`

## Important caveats
- This template is not a drop-in replacement for an unknown existing Worker. Merge carefully.
- The Worker uses a simple username/password login and signed session cookie. Add Cloudflare rate limiting/WAF protections to the login endpoint; for a school deployment, Cloudflare Access can provide an additional layer.
- Review the Worker template against the current Cloudflare D1 runtime and test all SQL batch behavior in a staging database before production.
- The API validates ticket quantity, ticket type, and total price, but you should also add a server-side allowlist of valid movie IDs/dates/showtimes and consider an idempotency key to guard against double-click/retry duplicate bookings.
- The D1 inventory counter and ticket writes are batched. Test booking, deletion, restore, concurrent bookings, and capacity edge cases before launch.
- A deleted ticket QR becomes invalid. Restoring a ticket can fail if its screening is already at capacity.
- Do not expose D1 credentials or admin secrets in frontend JavaScript.
- No claim is made that any file here has been deployed, connected, or verified against your account.

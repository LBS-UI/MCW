# Multimedia Club — integrated Cloudflare ticket system

This package keeps your existing full-site Worker (TTS, chat, members, announcements, events, push notifications, and other API routes) and adds a ticket API compatible with the current `index.html` movie booth page.

## Files
- `index.html` — current movie booth page with server-confirmed ticket ordering
- `worker.js` — your existing site Worker, updated with the compatible movie ticket endpoints
- `schema.sql` — D1 tables for ticket records and ticket audit history

## What was changed in the Worker
- Preserves the existing Worker routes and features.
- `GET /api/tickets/stock` returns `{ capacity, sold }`, matching the page.
- `POST /api/tickets` accepts the exact fields sent by the page: `day`, `movieId`, `date`, `qty`, and `type` (`standard` or `snack`).
- Movie title and showtime are validated and supplied by the Worker, not trusted from the browser.
- Prices are calculated server-side: Standard = ₱30; Snack Pack = ₱40.
- Successful orders are stored in D1 and generate a ticket code used by the QR lookup route.
- The database checks current active orders before inserting, so a show cannot exceed 30 tickets, including simultaneous booking attempts.
- `GET /api/tickets/{code}` verifies the QR ticket.
- `POST /api/tickets/reset` is compatible with the page's admin-token prompt. It soft-deletes active tickets, releasing the sold count while retaining ticket history. It accepts `ADMIN_TOKEN`; it can also accept a valid existing site Admin session token.
- Existing `/api/admin/tickets` management routes (active list, trash, audit, delete, restore) remain available.

## Cloudflare setup

1. Keep your existing Cloudflare Worker and its existing bindings/secrets. Use this updated `worker.js` as the Worker entry point; do **not** replace it with a separate minimal ticket-only Worker, or the rest of your site API routes would be lost.
2. Make sure the Worker has a D1 binding named `DB` pointing to your site's D1 database.
3. Run `schema.sql` against that same D1 database:
   `npx wrangler d1 execute YOUR_DATABASE_NAME --remote --file=./schema.sql`
4. Set a secret for the booth reset prompt:
   `npx wrangler secret put ADMIN_TOKEN`
   Enter a long private value. The same value is entered when the page asks for the booth admin token.
5. Deploy the updated Worker and keep the existing static-assets configuration/routes.

Your current Worker uses additional secrets and bindings for its other features (for example TTS, OneSignal, VAPID, and site sessions). Keep those existing settings unchanged.

## Movie configuration

The Worker movie allowlist currently matches the `DAYS` array in the supplied `index.html`:
- `dec10`: 1101 Your Name; 1102 The Iron Giant; 1103 Spider-Man: Brand New Day; 1104 Toy Story 5
- `dec11`: 1205 The Wild Robot; 1206 Swapped; 1207 Wish Dragon; 1208 Spirited Away

If you edit movie IDs, dates, titles, or showtimes in `index.html`, update `TICKET_MOVIES` in `worker.js` to match.

## Existing database warning

`CREATE TABLE IF NOT EXISTS` does not add missing columns to a table that already exists. If your D1 database already has an older `movie_tickets` table, check that it includes `deleted_at` and `deleted_by` before deploying this version. Add those columns only if they are missing.

## Test before opening the booth

1. Open the page in two different browsers/devices.
2. Place an order in the first browser and confirm the sold count updates in the second.
3. Try ordering the remaining capacity and confirm an extra order is rejected.
4. Scan a generated QR ticket and confirm its details load.
5. Test reset with the private `ADMIN_TOKEN` and confirm the sold count returns to zero.

Orders reserve ticket inventory; payment is still handled at the booth counter.

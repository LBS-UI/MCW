# Multimedia Club movie ticket D1 upgrade

This bundle is a code update for the Worker source you uploaded. It has **not** been deployed or tested against your live D1 database.

## What's included
- `worker.js`: your existing Worker routes preserved, with upgraded movie-ticket routes and an account-session security fix.
- `schema.sql`: fresh-install reference schema.
- `migrations/ticket_soft_delete_migration.sql`: run ONCE on the existing `multimedia` D1 database.
- `admin.html`: private ticket-management page using the existing users/session-token authentication.
- `FRONTEND_PATCH.md`: exact changes to the existing movie-booth HTML.
- `wrangler.example.toml`: based on the config you supplied.

## Before deploying
1. Back up the `multimedia` D1 database.
2. Check that `movie_tickets` exists. Your current Worker creates it lazily on a ticket API request.
3. Run `migrations/ticket_soft_delete_migration.sql` once against the **remote** `multimedia` database. Do not rerun the `ALTER TABLE` lines after they succeed.
4. Replace the deployed `worker.js` with this merged file, or merge its ticket-specific changes into your current source if your local file has newer changes.
5. Copy `admin.html` into `public/` so it is served by the existing `[assets]` configuration.
6. Apply `FRONTEND_PATCH.md` to the existing movie page.
7. Deploy and test in a controlled way before selling tickets.

## Existing authentication used by admin
The admin page uses the site's existing `POST /api/accounts` username/password-hash login and the `users.session_token` token checked by `requireAdmin()`. It does not create a separate hardcoded password. Only `Admin`, `Developer`, and `Owner` can manage tickets. Existing account rows must have their correct roles.

The Worker update also closes a serious issue in the existing `/api/accounts` `action: "session"` branch: it previously replaced the password hash of an existing account without checking the submitted password. The updated branch verifies the existing password hash before issuing a session.

## Ticket behavior
- `POST /api/tickets` inserts the ticket into D1 or returns an error; no ticket code is returned on failed insert.
- `GET /api/tickets/stock` counts only active (not trashed) tickets.
- `GET /api/tickets/{code}` returns only active tickets.
- `GET /api/admin/tickets?view=active|trash` lists records for an authenticated admin.
- `POST /api/admin/tickets/{code}/delete` soft-deletes a ticket and invalidates its QR.
- `POST /api/admin/tickets/{code}/restore` restores it only if that show remains within 30 active seats.
- `GET /api/admin/tickets/audit` lists recent delete/restore actions.
- Deleted tickets remain in D1; this bundle does not permanently erase records.

## Important checks
- The Worker currently allows at most 10 tickets per booking and 30 active tickets per `(day_key, movie_id)`.
- Prices are validated server-side as ₱30 for `Standard` and ₱40 for `Snack Pack`, matching the HTML you supplied.
- This keeps the existing database table `movie_tickets`; it does not replace the site's other D1 tables.
- The Wrangler config already binds D1 as `DB` with database name `multimedia`, so do not add a second binding.
- Existing `TTS_API_KEY`, chat keys, OneSignal keys, VAPID keys, and other secrets are not included in this bundle and should remain configured in Cloudflare.
- The Worker uses the existing `requireAdmin()` auth system; the browser must not be given a service key or D1 credentials.

## Staging test checklist
1. Open the movie page and check `/api/tickets/stock`.
2. Book one Standard ticket. Confirm a `movie_tickets` row exists in D1 and the returned QR code verifies.
3. Try a booking with invalid quantity/type/total; it should be rejected.
4. Sign in at `/admin.html` using a test Admin/Developer/Owner account.
5. Move the test ticket to Trash. Confirm stock decreases and its QR endpoint returns 404.
6. Restore it. Confirm stock increases and its QR verifies again.
7. Fill a show to 30 active tickets and confirm an additional booking is rejected.
8. Try restoring a trashed ticket when capacity is already full; it should return 409.
9. Confirm the audit log records delete/restore.
10. Check all other site features (TTS, chat, events, announcements, membership, push notifications) still work.

Do not claim this is live until these tests pass on your deployed Worker and D1 database.

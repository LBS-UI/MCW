# Frontend changes for the existing Movie Booth HTML

Apply these edits to the existing `movie.html` / movie-booth HTML. Keep the current styling and booking UI.

## 1. Replace `reserveTickets()` completely

Find the current `async function reserveTickets()` and replace it with:

```js
async function reserveTickets() {
  const response = await fetch('/api/tickets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      day: state.day.key,
      movieId: state.movie.id,
      title: state.movie.title,
      date: isoDate(state.day.date),
      time: state.time,
      qty: state.qty,
      type: TIERS[state.tier].label,
      total: TIERS[state.tier].price * state.qty
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.code) {
    throw new Error(data.error || 'Ticket was not saved. Please try again.');
  }

  SOLD[stockKey(state.day.key, state.movie.id)] =
    (SOLD[stockKey(state.day.key, state.movie.id)] || 0) + state.qty;
  renderAllDays();
  return data;
}
```

This intentionally has **no local/offline fallback**. If D1 does not save the ticket, the frontend must not print a ticket that looks valid.

## 2. Fix the QR payload line

Find:

```js
const payload = location.origin + (ticketData.verify_url || ('/movie.html?ticket=' + state.code));
```

Replace with:

```js
const payload = new URL(
  ticketData.verify_url || ('/movie.html?ticket=' + encodeURIComponent(state.code)),
  location.origin
).href;
```

This handles either a relative or absolute `verify_url` correctly.

## 3. Remove the local reset shortcut

Delete the entire `resetAllSeats()`, `maybeShowAdminReset()`, and `setupQuickResetShortcut()` function definitions. Also remove these calls wherever they appear:

```js
maybeShowAdminReset();
setupQuickResetShortcut();
```

That removes the public `?admin=1` reset button, secret `RESET` key sequence, and Ctrl/Cmd+Shift+1 reset shortcut. Use `/admin.html` for authenticated ticket management instead. Do not expose any route that resets all records.

## 4. Make stock loading visible when the API is unavailable

Replace `loadStock()` with:

```js
async function loadStock() {
  try {
    const response = await fetch('/api/tickets/stock', { cache: 'no-store' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.sold) {
      throw new Error(data.error || 'Ticket stock is unavailable.');
    }
    for (const key of Object.keys(SOLD)) delete SOLD[key];
    Object.assign(SOLD, data.sold);
  } catch (err) {
    console.error('Could not load ticket stock:', err);
    alert('Ticket availability could not be loaded from the server. Please reload before booking.');
  }
  renderAllDays();
}
```

`reserveTickets()` still rejects a booking if the API is unavailable, even if a visitor dismisses this alert.

## 5. QR verification

The existing QR page should request `GET /api/tickets/{CODE}`. The upgraded Worker returns `404` for a ticket in Trash, so deleted tickets no longer verify. Preserve the existing response handling that reads `data.ticket`.

## 6. Put the admin page in the public assets folder

Copy `admin.html` to the same `public/` folder as the movie page. Then visit:

`https://YOUR-SITE-DOMAIN/admin.html`

It uses the existing `/api/accounts` login endpoint and accepts only roles `Admin`, `Developer`, or `Owner`. The account must already exist in your `users` table; do not add a hardcoded password to HTML.

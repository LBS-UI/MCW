# Frontend patch for the existing Movie Booth Selections HTML

Apply these changes to the uploaded HTML. Keep all CSS, posters, intro, ticket printer, and QR rendering unchanged.

## 1. Replace `reserveTickets()` entirely

The current version catches all backend failures and generates a local ticket code. That means it can print a ticket that was never saved. Replace it with:

```js
async function reserveTickets() {
  const response = await fetch('/api/tickets', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      day: state.day.key,
      movieId: state.movie.id,
      title: state.movie.title,
      date: isoDate(state.day.date),
      time: state.movie.timeRange || state.time,
      qty: state.qty,
      type: TIERS[state.tier].label,
      total: TIERS[state.tier].price * state.qty
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.code) {
    throw new Error(data.error || 'Ticket could not be saved. Please try again.');
  }

  // Only update the UI after the Worker confirms that D1 saved the ticket.
  SOLD[stockKey(state.day.key, state.movie.id)] =
    (SOLD[stockKey(state.day.key, state.movie.id)] || 0) + state.qty;
  renderAllDays();
  return data;
}
```

This deliberately has no local/offline fallback. A real ticket must not be printed unless the API confirms the save.

## 2. Fix QR payload construction

Find the line in the printing function that looks like:

```js
const payload = location.origin + (ticketData.verify_url || ('/movie.html?ticket=' + state.code));
```

Replace it with:

```js
const payload = location.origin + location.pathname + '?ticket=' + encodeURIComponent(state.code);
```

The old expression can incorrectly prepend the site origin to an already-absolute `verify_url`. The new version makes the QR open the current page with `?ticket=CODE`, matching the verification logic in your HTML.

## 3. Do not reset sold counts in the browser

The current `resetAllSeats()` clears the in-memory `SOLD` object and calls `/api/tickets/reset`. Remove or disable:
- `resetAllSeats()`
- `maybeShowAdminReset()`
- `setupQuickResetShortcut()`
- the calls `maybeShowAdminReset()` and `setupQuickResetShortcut()` at initialization
- any secret `RESET` key sequence or Ctrl/Cmd+Shift+1 reset shortcut

The reset API in the supplied Worker template returns HTTP 410. Seat counts must come from D1 and must not be reset independently of ticket records. Use the admin trash/restore controls instead.

## 4. Refresh stock from D1

Keep your existing `loadStock()` function. It already calls `/api/tickets/stock`. Ensure it stays in the initialization sequence. For safer handling, replace it with:

```js
async function loadStock() {
  try {
    const response = await fetch('/api/tickets/stock', { cache: 'no-store' });
    if (!response.ok) throw new Error('Could not load seat availability');
    const data = await response.json();
    Object.keys(SOLD).forEach(key => delete SOLD[key]);
    if (data.sold) Object.assign(SOLD, data.sold);
  } catch (err) {
    console.error('Stock API unavailable:', err);
    // Do not invent local stock. Show a visible error or disable booking
    // until the server is reachable.
  }
  renderAllDays();
}
```

## 5. Make sure the QR lookup handles deleted tickets

Your current lookup uses `GET /api/tickets/CODE` and checks `data.ticket`. The Worker template returns a ticket only if `deleted_at IS NULL`. A deleted ticket therefore displays “Ticket not found,” which is intentional.

## 6. Admin page

Place `admin.html` beside the movie page and open `/admin.html`. The dashboard logs in through `/api/admin/login`; it does not rely on `?admin=1`. The Worker must be deployed with the D1 binding and secrets configured first.

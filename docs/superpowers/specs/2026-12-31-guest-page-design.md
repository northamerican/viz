# Guest page — design

## Intent
Friends on the home Wi-Fi open `http://<mac-ip>:1989` on their phones and get a bare page: what's
on the TV, a box to add a song by link, and what's coming up. The full interface stays on the Mac.
Guests aren't malicious (closed, password-protected network), so routing is the only barrier.

## Goals
- Anyone not on the Mac (request not from loopback) who opens `/` gets the guest page; the Mac gets the full app.
- Guest page shows: now playing (thumbnail, title, artist, progress through the song), an
  add-by-link form, and the upcoming queue (read-only). Live: updates as the queue and TV change.
- The host can preview it at `http://127.0.0.1:1989/guest.html`.

## Non-goals / anti-goals
- No video, no play/pause/seek, no AirPlay, no accounts, no settings, no removing or reordering.
- No server-side lock on host functions (user's call: guests aren't malicious).
- No HTTPS (deferred).

## Approaches (picked in conversation: B)
- A. One app that hides host parts by role — rejected: host checks scattered through components, guests load everything.
- **B. Second small page reusing parts (picked).** Separate Vite entry (`guest.html` → `src/guest.ts` → `Guest.vue`) sharing the store, live updates, `usePlayback`, `nowPlayingText`, and the add-by-link logic.
- C. Separate app — rejected: duplication.

## Design
- **Routing (server):** a middleware before Vite/static rewrites `GET /` and `/index.html` to
  `/guest.html` when the request's remote address isn't loopback (`127.0.0.1`, `::1`,
  `::ffff:127.0.0.1`). Pure, unit-tested `isLoopbackAddress(address)`.
- **Build:** `guest.html` added as a second Vite input so production builds include it.
- **Now playing:** from the host's reported playhead / channel clock (already built).
  `usePlayback` rule change: *a page without its own player follows the host* (guest page, or the
  host previewing `/guest.html`), and when nothing resolves it shows nothing instead of time 0.
- **Progress:** elapsed/duration of the current item from the playout ranges (pure helper, tested).
  Standby/filler shows "Standby"; nothing on shows "Nothing playing".
- **Up next:** active queue items after the current one; if nothing's current, items after the
  last one that aired. Plain rows: title, artist, a small state icon (no video yet / error). Pure
  helper, tested. Interstitials hidden from the list.
- **Add a song:** the add-by-link form is split out of the popover (`AddLinkForm.vue`); the host's
  popover wraps it, the guest page shows it inline, always visible. Adds to the active queue.
- **Layout (phone-first, single column, max ~32rem wide):** header (logo + colour mode), now-playing
  card, add form, "Up next" list.

## Testing
Unit: `isLoopbackAddress`, current-item progress, up-next selection. Type check + lint. Manual: phone
gets the guest page, Mac gets the full app, `/guest.html` preview, add a link from the phone, queue
and now-playing update live.

## Left to the builder
Exact styling, copy, empty states.

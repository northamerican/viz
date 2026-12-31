# Host playhead on the server — design

## Intent
Every page plays the HLS stream with its own playhead, and the server's channel clock only moves
forward with wall time, so nothing outside the host page knows what's on the TV. When the host
rewinds, other devices keep showing the live edge; an iPhone that hasn't pressed play reports
position 0 and shows the first queue item. The host page drives AirPlay, so its playhead *is* the
TV. Send it to the server so other pages (and soon the guest page) can show what's actually on.

## Goals
- The host page reports its stream position to the server: on play, pause, seek, and every few seconds.
- Other pages show "now playing" (player title, queue highlight, media session) from that report.
- With no host report, other pages fall back to the server's channel clock.

## Non-goals
- Seeking/playing other devices to match the host (they keep their own video for now; the guest page will have none).
- Guest page, host-only routing, add by link (separate work, in that order after this).

## Approaches
1. **Host reports stream time; server keeps it in memory and broadcasts (picked).** One number plus
   session id and paused state. Clients already map stream time → range → queue item, so
   `usePlayback` stays the single source of "now playing".
2. Host reports the queue item id. Rejected: clients would lose the position within the song, and
   filler/standby has no item id.
3. Derive from the server clock only. Rejected: seeking never reaches the server; this is the bug.

## Design
- **Who is host:** the page is opened at `127.0.0.1` / `localhost` (`location.hostname`). Only the host reports.
- **Report:** `{ sessionId, time, paused }`, sent by a telefunction on `play`, `pause`, `seeked`, and
  every 5 s while the page is open (throttled). On `pagehide` the host sends a "gone" report.
- **Server state:** kept in memory on a `global` (telefunc and HTTP load separate module instances;
  the event emitter is already global), not written to disk. Stamped with the server's receive
  time. Changes emit a `playhead:write` server event, which pages already subscribe to through the
  events stream.
- **Reading it:** `onGetPlayhead()` returns the report plus its age in ms measured on the server, so
  client/server clock skew doesn't matter. Pages extrapolate: `time + (paused ? 0 : age)`.
- **Valid report:** same session id as the current playout, not "gone", and younger than 5 min
  (Safari throttles timers in background tabs, so the interval can't be trusted to keep it fresh).
  Otherwise fall back to the channel clock: the playout summary gains `clock`/`clockAt` and pages
  extrapolate it the same way.
- **Client:** `usePlayback`'s position = own video time on the host page; on other pages, the
  extrapolated host/clock time, ticking once a second. The resolve step is a pure function with unit tests.
- **Small fix included:** an item with no artist (e.g. the "viz" interstitial) no longer shows
  "Filler between videos"; that caption is only for filler.

## Testing
Pure resolve logic unit-tested with Node's built-in test runner via `tsx --test` (no new
dependencies; adds an `npm test` script). Manual check: iPhone shows the right song before
pressing play; rewinding on the host updates the iPhone within a few seconds.

## Left to the builder
Exact throttle, file placement, naming.

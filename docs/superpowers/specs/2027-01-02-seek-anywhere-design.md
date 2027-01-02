# Seek anywhere — design

Branch `seek-anywhere`, off `multiple-queues` (with `master` merged in). Builds on Play from here,
`QueueStart`, `resumePoint` and mid-song session starts from that branch.

## Intent
While a song is airing, the host can't get past it. Next, the seek bar and the queue rows only
reach what the server has already put in the live stream (~45 s ahead of the TV), so during a
65-minute album the only way out was deleting the song. How far they reach also depends on
history: pausing lets the server keep releasing, so after a pause much more becomes reachable, for
good. What's been sent to the TV shouldn't be the host's concern. The player's controls should
reach **any point of any queue** that's downloaded, always, with the stream staying alive on
Safari and AirPlay.

## Goals
- **Next / Previous** always work when there's an airable song in that direction.
- **Seek bar** is the **whole active queue**, not the stream: it runs from the queue's first song
  to its last, and every point on it is reachable. Play Queue, then a jump to a song an hour in,
  starts a new stream but shows 1:00:00 elapsed.
- **Queue rows** (any queue): every downloaded and encoded point can be clicked or scrubbed. The
  only stripes left mean "not downloaded/encoded yet".
- **Preview while dragging** (bar and rows): the page shows real frames at the spot under the
  pointer, even with AirPlay on. The TV moves once, on release.
- **Deleted songs never play**, even when their segments were already released (after a pause,
  or replaying an ended session).
- Remotes (the host page on a phone) get the same behaviour.

## Non-goals
- Changing how pause grows the released part. The channel clock must keep running while paused
  (the playlist must keep growing or Safari drops the stream) and never moves back. With this
  design the released part only decides **instant vs. brief reload**, not what's reachable, and
  the UI no longer shows it.
- Preview on the guest page (guests have no transport controls).

## Anti-goals
- Restarting the stream more than once per gesture (a drag, a click, a Next press).
- Ever rewriting or pre-listing a live session's timeline, or adding `#EXT-X-ENDLIST` to it while
  it's live. Every jump outside the released part is a **new session** that grows normally.
- A deleted song airing, or showing "Nothing playing" while its released segments are on screen.
- Converting times between the bar and the stream to hide deleted stretches (too complex; crossed-off rows and skipping instead).
- A stray touch drag jumping to another song (keep master's "on touch, only the playing song's row
  scrubs").

## Constraints (how it works today)
- `usePlayback`: `nextTrackStart` is only defined when the next track start is `<= seekableEnd`,
  else Next is disabled. `seekStream` clamps to the player's seekable range. `previousTrack` can't
  go before the session's first track.
- `Seeker.vue` emits `seek` on every `input` and clamps to `seekableMax`. Its `max` is
  `totalDuration = max(seekableEnd, listedEnd + unreleasedDuration)`. `unreleasedDuration` counts
  encoded-but-unreleased video of the last-aired item and every later airable item (undownloaded
  items count 0). Up to `listedEnd` the bar is stream time (filler included); past it, queue time
  from the write head onwards.
- `QueueItemRow.vue`: the row's background is a seeker over the song's own time. Reachable part =
  `toItemTime(seekableEnd)` over the song's released ranges; the rest is striped and inert. Rows
  only have ranges when their queue is active; a song not yet released can't be scrubbed, and
  clicking another song seeks to its first range (so only if released). Mouse drags seek live and
  roam across rows; touch drags preview and commit on release, and only on the playing row
  (`canScrubRow`, master `3a458ee`); a tap on another row plays it.
- New session at a song and offset: `onActivateQueue(queueId, start)` → `sessionStart` →
  `resetSession(queueId, cursor, startAt)`. `resumePoint` turns `{ queueItemId, videoId, time }`
  into a cursor + start segment (accurate to one ~6 s segment). The client follows with
  `useStreamRestart().startNewSession(summary)` (remotes send `restart`). Works for any queue:
  activating another queue saves the outgoing playhead.
- `QueuesDb.getQueueWithVideos` drops removed items, so the client can't name a range whose item
  was removed. Playout stops releasing a removed item; its released segments stay.
- An ended session's playlist ends in `#EXT-X-ENDLIST` (`vizM3u8`); that's why an ended stream can
  be scrubbed with frames: Safari treats it as a finished video.

## Approaches
**Reaching unreleased points** — picked: start a new session at the target (the Play from here
path). Rejected: re-pointing the live session's write head (the TV first plays out the ~45 s
already listed, so the jump lands late); listing further ahead (Safari treats listed media as
fixed, and it wouldn't reach arbitrary points anyway).

**When the TV moves during a drag** — picked: preview while dragging, one move on release, inside
and outside the released part alike, on the bar and rows, mouse and touch. One rule, and AirPlay
stutters on bursts of seeks anyway. Rejected: live seeking inside the released part with
commit-on-release outside it (two behaviours on one control); live restarting (dozens of
restarts per drag).

**Preview source** — picked (A): a finished (`ENDLIST`) playlist per queue, played by a second,
muted `<video>`. Rejected: B, song thumbnail + time only (can't find a spot by sight); C, per-song
frame strips (extra encoding for every song; the host runs on the server machine, so bandwidth
isn't a concern).

## Design

### Queue points and jumps
A **queue point** is `{ queueId, queueItemId, time }` (time into the song's video). Every control
resolves its target to a queue point, then jumps:
- **Instant**: the point is the active queue's and is in the current session's seekable range
  (`<= seekableEnd`) → `seekStream(streamTime)`.
- **New session**: otherwise → `onActivateQueue(queueId, { from: "item", queueItemId, time })`,
  then `startNewSession(summary)`. This also makes an inactive queue the playing one (its outgoing
  playhead is saved as today).

`QueueStart`'s `"item"` variant gains an optional `time`; `sessionStart` passes
`{ queueItemId, videoId, time }` to `resumePoint`. Without `time` it behaves as today.

### Queue time
The bar, the elapsed/total display and ±10 s run on **queue time**: the active queue's airable
songs' encoded durations laid back to back (no filler, removed and errored songs left out). It
doesn't depend on which session is playing or where it started.
- Total = `queueDuration(items)`.
- Elapsed = `queueTimeAt(ranges, items, streamTime)`: the TV's stream time mapped through the
  current session's ranges. Inside a kept song's range it's that song's start in queue time plus
  the offset into it; on filler it holds at the end of the song before it; on a removed song's
  range it's the start of the next kept song.
- Bar target = `pointAtQueueTime(items, queueTime)`: walk the airable songs to the one containing
  that time (clamped to the last song's end), giving a queue point that jumps as above.
(These replace the earlier stream-time bar with `listedEnd` and `unreleasedDuration`.)

### Next / Previous
- **Next**: start of the next airable song after the current one. Enabled whenever one exists.
- **Previous**: restart the current song past 3 s, else the previous airable song, including songs
  before where this session started.
- Both skip removed and errored items, and jump as above (instant or new session).

### Seek bar
- `Seeker` no longer clamps to `seekableMax` and no longer seeks on `input`: it emits
  `preview(time)` on `input` and `seek(time)` on `change` (release, or a keyboard step).
- Its `max` is the queue total; its value is the queue-time elapsed (or the drag time while
  dragging).
- Shading: played | rest. The released/unreleased split is no longer shown.
- While dragging, the time display shows the preview time.
- ±10 s move by queue time and jump like any other target; disabled at the queue's start / end.

### Queue rows
- Reachable part of a row = the song's encoded duration (still growing while it encodes). Stripes
  only for the part not downloaded/encoded yet; a song with nothing encoded stays inert.
- Rows of **any** queue get this, not just the active one; played-fill and "current" stay
  active-queue-only.
- Click: the playing row seeks to the click point; any other row starts its song from 0
  (in another queue, that queue becomes the playing one).
- Drag, mouse and touch alike: preview while dragging, one jump on release. Mouse drags may still
  roam across rows; touch keeps master's rule (only the playing row scrubs; a tap plays).
  `live` seeking goes away.

### Preview player
- Server: `GET /preview/<queueId>.m3u8`, a finished playlist (VOD, `#EXT-X-ENDLIST`) of the queue's
  airable songs in order, each song's encoded segments, no filler, deleted songs left out.
- The client maps a queue point to preview time (sum of earlier songs' encoded durations + time).
- A muted `<video>` overlaid on the player area (with AirPlay on, over the placeholder) shows while
  a drag is in progress: it loads the playlist for the dragged queue on the first `preview` of a
  drag (reloading if the queue changed since), seeks to the point, and hides on release.
- Fallback: until the preview has loaded, or where a point has no segment, show the song's
  thumbnail and title.
- Remotes show the preview on their own page; only the final jump is sent to the host.

### Deleted songs
Two cases, by whether the song is in the live stream:
- **Not in the live stream** (its queue isn't playing, or none of it has been released): deleted
  outright, as today. The row goes, the bar closes up, Next skips it. No restart.
- **In the live stream** (played, playing, or released ahead):
  - The row stays, **crossed off** and dimmed, not clickable or scrubbable. It takes no space on
    the bar (queue time leaves removed songs out); while its released segments are on screen the
    elapsed time sits at the next kept song's start until the skip lands.
  - It never plays: deleting the **playing** song skips it at once; playback reaching a released
    deleted song skips it (looking slightly ahead, so none of it shows); a drag landing on its
    stretch lands past it. Skipping = seek to the next kept song's start if released, else a new
    session at the next airable song.
  - Crossed-off rows disappear when a **new stream starts** (Play, Play from here, switching
    queues, a restart jump, off-air → new session). A page reload mid-stream still shows them.
- Mechanism (builder may refine): the client payload includes a queue's removed items that have
  video entries in the current session, marked `removed: true`; the client draws a removed item
  only while its id is in the current `store.playout.ranges`, so rows vanish on a new session
  without a refetch. Server-side lists (downloader etc.) keep excluding removed items.

### Stream state reads
Starting a session returns the session it just created, not a re-read of the shared playout copy.
Every read of the playout file (stream state, queue list, the live playlist, guest removal) runs in
the playout queue (`withPlayout`). An unqueued read can swap the in-memory copy back to the
on-disk old session mid-write; Play then got the old stream, the new one replaced the src a
moment later, and `play()` was aborted.

### One restart at a time
While a new session is starting, transport controls and row jumps are busy (like Queue.vue's
`starting` guard); presses during it are ignored.

### Remote commands
- The host page resolves `next`, `previous` and `seek` with the same jump logic; a remote `seek`
  past the released part starts a new session on the host.
- Row jumps into an inactive queue or past the released part need a queue point, not a stream
  time: add a `jump` command carrying `{ queueId, queueItemId, time }` (or have the remote call
  `onActivateQueue` itself and send `restart`, as Play from here already does; builder's call).
- A remote's bar is the same queue-time bar as the host's.

## Left to the builder
- Names, the preview overlay's look and size, where the queue-point helpers live (pure, tested
  without the db, like `queuePlayhead.ts`).
- Whether preview playlists are cached per queue revision.
- The remote row-jump mechanism (above).

## Testing
- Unit tests: queue time ↔ stream time (`queueTimeAt`, `pointAtQueueTime`, `queueDuration`:
  filler, removed songs, clamping); bar point → queue point;
  instant-vs-new-session decision; Next/Previous targets incl. before the session start;
  `sessionStart` with `time`; preview playlist contents (`ENDLIST`, no filler, deleted songs
  left out) and queue point → preview time.
- By hand in Safari, AirPlay off and on: Play Queue, then click a song an hour in (new stream,
  elapsed shows ~1:00:00, keeps playing); Next through a long song; drag the bar past the released
  part and release (exactly one reload); drag inside it (no reload); scrub a song far down the
  queue; click a row in another queue; pause 2 min, resume, delete a released song before it plays;
  replay an ended session across a deleted song; touch drag on a non-playing row does nothing.

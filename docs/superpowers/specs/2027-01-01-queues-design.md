# Multiple queues — design

## Intent
The host has one queue, and the only way to start fresh is Clear, which throws the list away.
The host wants to keep several named queues (a warm-up list, last Friday's party, …), switch the
TV between them, and come back to one where it left off. All queues are equal: any of them can be
made the playing one, changed, or deleted at any time. There is no separate "saved queue" concept.

## Goals
- Create (empty), rename, duplicate, delete queues from the host page. Clear is removed:
  making a new queue or deleting one replaces it.
- View and edit any queue without putting it on the TV.
- Make any queue the active (playing) queue. The TV cuts over right away.
- Each queue keeps its own **playhead**: the song and the time into it where the TV was when the
  queue stopped being active. Making the queue active again starts the stream there, mid-song.
- "Play from here" on any song: start a fresh stream at that song.
- Play (existing) keeps meaning "restart the active queue from the top".

## Non-goals
- Export to a YouTube playlist (next, separate design; it will need the write OAuth scope and is
  capped by YouTube quota at ~190 songs/day).
- Starting at an arbitrary time inside a song by hand (only resume uses mid-song starts).
- "Switch after this song". Can be added later.
- Showing which songs aired on earlier nights (approach C below).

## Anti-goals
- Breaking the live stream: the HLS playlist must keep growing every ~target duration (Safari kills
  a static playlist). Every start point is a **new** session that grows normally; never rewrite or
  pre-list a session's timeline.
- A saved playhead that silently points at the wrong song after the queue is edited.

## Constraints (how it works today)
- `queues.json` already holds `queues: Queue[]` with `name` and `active`; only one queue exists and
  the UI shows only the active one (`Queues.vue`). `Queue.vue` renders inert name badges when there
  is more than one.
- `playout.json` holds a **single** `PlayoutSession` (`queueId`, `entries`, `cursorQueueItemId`,
  `clock`). `doPublish` resets the session with no cursor when the active queue differs from the
  session's queue, i.e. switching starts from the top.
- The off-air restart already starts a session after a given item (`resetSession(queueId, cursor)`).
- Entries carry `firstSegment`, so a run can begin partway into a video. Segments are ~6 s
  (`hlsSegmentTime`), so mid-song starts are accurate to one segment.
- The TV's position is the host playhead (`getHostPlayhead()`, in memory, session-relative stream
  time) or, failing that, the session's channel clock. `summarize(session).ranges` maps stream time
  to queue item / filler.
- Videos are stored per video id, shared across queues, so a switched-to queue reuses downloads.
- Guests add to, and see, the active queue.

## Approaches
- **A. A saved playhead on each queue (picked).** When a queue stops being active, record
  `{ queueItemId, time }` from the TV's position; resuming starts a new session there. Small, reuses
  the existing restart path.
- B. Keep one playout session per queue. Rejected: an old session's timing is stale on return, so it
  would be restarted anyway; more storage and code for the same result.
- C. Mark songs "aired" as they play and resume after the last one. Rejected for now: needs reset
  rules for Play / Play from here, for a display nobody asked for.

A queue-wide timestamp ("1:23:45 into Queue 1") was considered as the playhead format and rejected:
it shifts whenever earlier songs are added, removed, or lack a duration yet, and stream filler
never existed in the queue. Song + time keeps pointing at the same moment.

## Design

### Data
- `Queue` gains `playhead: { queueItemId: string; time: number } | null` (time = seconds into that
  song's video). Missing on old data = `null`.
- `PlayoutSession` gains a way to start its first item at a segment other than 0 (e.g.
  `startSegment`), used by `doPublish` when it first appends that item. Exact shape is the
  builder's.

### Capturing the playhead
Whenever the session for queue X is replaced because another queue becomes active (switch, Play or
Play from here in another queue), save X's playhead first:
1. Stream time = host playhead if valid for this session (same rules as `usePlayback`), else the
   session clock.
2. Find the range at that time. Video range → `{ queueItemId, time: offset into the video }`
   (account for the entry's `firstSegment`). Filler range → the song before it at its end, which
   resumes at the next song.
3. No range (empty session) → leave the queue's playhead as it was.

### Starting a stream
- **Make active (switch):** start at the queue's playhead. Segment = the one containing `time`.
  If that song is removed or errored, or `time` is past its last segment, start at the next airable
  song. If its video changed or is gone (different video id, or not enough segments yet), start
  that song from 0. No playhead → from the top.
- **Play:** from the top; clears the active queue's playhead.
- **Play from here (song S in queue Q):** if Q isn't active, save the current queue's playhead and
  make Q active; start a new session at S from 0.
- All three create a new session id, so pages reload the stream as Play does today (`sendControl
  restart` on remotes, `restartStream` on the host).

### Queue actions
- **New queue:** empty except the intro item, named "Queue N" (next free N),
  not active.
- **Rename:** any queue, any time. Names needn't be unique.
- **Duplicate:** copies items (new ids, removed items dropped, `addedBy` dropped so guests can't
  remove songs in the copy) and linked playlists; name "<name> copy"; not active; no playhead.
- **Delete:** asks for confirmation. Stops that queue's downloads (as Clear did), except videos
  the active queue also uses (builder's call, from the review).
  - Not the playing queue while other queues exist: make another queue play first.
  - **The only queue** (decided): deleting it creates a fresh "Queue 1" in its place, which
    becomes the active queue, so there is always a queue. The stream restarts on the new queue
    (which holds only the intro item), as Clear used to. The guest page shows the new name.
- **Clear is removed** (decided): the Clear button, `onClearQueue` and `QueuesDb.clearQueue`
  go; their download-stopping and session-reset logic move into Delete.

### Host page: viewing is separate from playing (decided)
The host can open and edit any queue without putting it on the TV.
- The host page keeps a **viewed queue** (client state; defaults to the active queue, and follows
  it when the viewed queue is deleted). The Queue panel shows the viewed queue.
- The Queue panel title becomes a menu: the list of queues (the playing one marked, the viewed one
  checked; picking one only changes the view), then New queue, Rename…, Duplicate, Delete….
  This replaces the inert badge row. New queue and Duplicate switch the view to the new queue.
- The panel makes plain whether the viewed queue is on the TV (e.g. a "Playing" badge vs a
  "Not playing" state).
- **Viewed queue is active:** Play (from the top), as today.
- **Viewed queue is not active:** **Play** puts it on the TV at its saved playhead (from the top if
  none); a secondary "Play from start" does so from the top. Its saved playhead shows as a marker
  on that song, e.g. "Resumes here · 2:13".
- Each song's ⋯ menu gains **Play from here**, in any queue.
- **Adding songs from the host page** (search, add by link, Library/playlists) goes to the
  **viewed** queue: every add path takes an explicit queue id instead of defaulting to
  `QueuesDb.activeQueue`.
- Guest page: its header shows the active queue's name (done 2027-01-01, replacing the hardcoded
  "Happy New Year 2027 🎉"). Otherwise unchanged: guests see and add to the active queue, following it through the existing
  `queues:write` events.
- **Background work only for the active queue:** an inactive queue's linked playlists aren't checked
  for new songs and its videos aren't downloaded until it becomes active, so it never competes with
  what's playing. The `updatesQueue` check (today a timer in `Queue.vue`, for the queue on screen)
  must run for the active queue whether or not it is the one being viewed. Viewing an inactive
  queue may show its items without videos ("not downloaded").
- Queue-item state that only makes sense on the TV (now-playing highlight, filler markers) shows
  only when the viewed queue is active.

## Left to the builder
- Exact session field for the start segment, and where the capture helper lives (server side, next
  to `playout.ts`).
- Telefunction names and whether switching goes through an extended `onPlayQueue`.
- Tests: playhead capture (video range, filler range, firstSegment offset), resume fallbacks
  (removed song, changed video, past end), duplicate/delete rules.

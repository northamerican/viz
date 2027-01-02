# Seek Anywhere Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Next, Previous, the seek bar and every queue row reach any encoded point of any queue: an instant seek when the point is already in the live stream, otherwise one new stream session there; drags preview real frames and move the TV once, on release; deleted songs never play.

**Architecture:** A pure shared module (`src/queuePoint.ts`) turns bar times, row clicks and Next/Previous into *queue points* `{ queueId, queueItemId, time }` and decides seek vs. new session. One client composable (`useJump`) carries out a jump (host or remote). The server gains an optional `time` on `QueueStart`'s `"item"` start and a finished per-queue preview playlist (`/preview/<queueId>.m3u8`) that a second muted `<video>` plays during drags.

**Tech Stack:** Vue 3 + Nuxt UI, telefunc, Express 5, Safari native HLS, `node:test` via `tsx --test`.

**Spec:** `docs/superpowers/specs/2027-01-02-seek-anywhere-design.md`

## Global Constraints

- Never rewrite, pre-list or `#EXT-X-ENDLIST` the live session (`vizM3u8`); every out-of-stream jump is a new session via `onActivateQueue`.
- At most one stream restart per gesture (drag, click, Next/Previous press); presses while a restart is in flight are ignored.
- One rule for drags, bar and rows, mouse and touch: preview while dragging, one jump on release. No live seeking on drag.
- Touch keeps master's rule: only the playing row scrubs (`canScrubRow`); a tap on another row plays it; a touch scrub is dropped if the song changes before release.
- The UI no longer shows the released/unreleased split. Row stripes mean only "not downloaded/encoded yet".
- Deleted songs in the live stream stay as crossed-off rows with their bar stretch, never play, and vanish when a new stream starts; deleted songs not in the stream are removed outright. No bar/stream time conversion.
- "Airable" and "encoded duration" have one definition (Task 1), used by client and preview playlist alike, so bar, rows and preview agree.
- Pure helpers import no db modules (tests must not open the data files).
- Tests: `npm test`. Types: `npx vue-tsc --noEmit`. Lint: `npx eslint <files>`.

## Review Focus

1. **Next mashed during a restart** — the second press is ignored, not queued into a second restart (`useJump`'s module-level `jumping` guard, Task 4; checked by hand in Task 6).
2. **A point in filler** (bar dragged onto Standby) — resolves to the start of the next video, never to null or a filler time (Task 1 test `barPoint: filler → next video start`).
3. **Bar dragged past the end of all encoded video** — clamps to the last encoded point instead of doing nothing (Task 1 test `barPoint: past the end clamps`).
4. **A song still encoding** — the preview playlist and `encodedDuration` list only encoded segments, so a drag can't target unencoded time (Task 1 and Task 3 tests).
5. **Replaying an ended (off-air) session across a deleted song** — it's crossed off and skipped, with a new session when nothing later is listed (Task 5 test `removedSkipTarget: nothing later listed`).

---

### Task 1: Queue-point helpers

**Files:**
- Create: `src/queuePoint.ts`
- Test: `src/queuePoint.test.ts`
- Modify: `src/composables/usePlayback.ts` (`unreleasedDuration` uses `encodedDuration`)

**Interfaces:**
- Produces (all exported from `src/queuePoint.ts`, types only from `"Viz"`):
  - `type QueuePoint = { queueId: string; queueItemId: string; time: number }`
  - `type ItemPoint = Omit<QueuePoint, "queueId">`
  - `type AirableItem = Pick<QueueItem, "id" | "removed" | "error"> & { video?: Pick<Video, "segmentDurations" | "error"> | null }`
  - `encodedDuration(video: AirableItem["video"]): number` — sum of `segmentDurations` (0 if none).
  - `isAirable(item: AirableItem): boolean` — `!removed && !error && video && !video.error && encodedDuration(video) > 0`.
  - `streamTimeOf(ranges: PlayoutRange[], point: ItemPoint): number | null` — through that item's video ranges using `videoOffset`; null when not listed.
  - `barPoint(ranges: PlayoutRange[], items: AirableItem[], barTime: number): ItemPoint | null`
  - `planJump(point: QueuePoint, activeQueueId: string | null, ranges: PlayoutRange[], seekableEnd: number): { kind: "seek"; time: number } | { kind: "session"; point: QueuePoint }`
  - `nextPoint(items: AirableItem[], afterItemId: string | null): ItemPoint | null` — `time: 0` at the first airable item after `afterItemId` (null → first airable).
  - `previousPoint(items: AirableItem[], current: ItemPoint | null): ItemPoint | null` — `current.time > 3` → `{ current item, 0 }`; else the previous airable item at 0; at the first item, itself at 0.
  - `previewTime(items: AirableItem[], point: ItemPoint): number | null` — sum of `encodedDuration` of airable items before it + `time`; null if the item isn't airable.

`barPoint` rules (the algorithm the signature doesn't fix):
- `barTime` inside a listed video range → `{ range.queueItemId, range.videoOffset + barTime - range.start }`.
- Inside a listed filler range → the next listed video range's start point; if none, continue as past the listed end.
- At or past the listed end (`ranges.at(-1)?.end ?? 0`): walk from the write head. The last listed video range's item contributes `encodedDuration - (videoOffset + (end - start))`; then each later airable item in `items` order contributes its `encodedDuration`. No listed video range → walk airable items from the first.
- Past all of it → the last item at its `encodedDuration` (clamp). No airable items at all → null.

- [ ] **Step 1: Write the failing tests** in `src/queuePoint.test.ts` (style of `queuePlayhead.test.ts`: small `item()`/`range()` builders, `node:test`, `assert/strict`):
  - `encodedDuration sums segments; isAirable rejects removed, errored, video error, nothing encoded`
  - `barPoint: inside a video range` — ranges `[{video a, 0–12, videoOffset 0}]`, `barPoint(…, 5)` → `{ queueItemId: "a", time: 5 }`
  - `barPoint: mid-song start uses videoOffset` — range `a` 0–12 with `videoOffset: 30`, time 2 → `{ a, 32 }`
  - `barPoint: filler → next video start` — `[video a 0–12, filler 12–18, video b 18–30]`, time 14 → `{ b, 0 }`
  - `barPoint: past the listed end walks the queue` — items a (18 s encoded), b (12 s), c (removed), d (6 s); ranges `[video a 0–12]`; time 12 → `{ a, 12 }`; 20 → `{ b, 2 }`; 31 → `{ d, 1 }`
  - `barPoint: past the end clamps` — same setup, time 999 → `{ d, 6 }`
  - `planJump: listed and seekable → seek; listed but past seekableEnd → session; other queue → session` (assert `time` and `point`)
  - `nextPoint skips removed and errored`; `previousPoint restarts past 3 s, else previous airable`
  - `previewTime skips non-airable items and counts only encoded time` (item still encoding: `segmentDurations` shorter than its full length)

- [ ] **Step 2: Run** `npx tsx --test src/queuePoint.test.ts` — Expected: FAIL (module not found).

- [ ] **Step 3: Implement** `src/queuePoint.ts` with the signatures above. In `usePlayback.ts`, `unreleasedDuration` uses `encodedDuration(video)` in place of `video.duration` and `isAirable` in place of its inline filter.

- [ ] **Step 4: Run** `npm test` and `npx vue-tsc --noEmit` — Expected: all pass.

- [ ] **Step 5: Commit** `git add src/queuePoint.ts src/queuePoint.test.ts src/composables/usePlayback.ts && git commit -m "Queue points: map bar times and tracks to song + time"`

---

### Task 2: Start a session mid-song at any song

**Files:**
- Modify: `src/types/viz.d.ts` (`QueueStart`), `src/server/queuePlayhead.ts` (`sessionStart`)
- Test: `src/server/queuePlayhead.test.ts`

**Interfaces:**
- Produces: `QueueStart` `"item"` variant becomes `{ from: "item"; queueItemId: string; time?: number }`. `onActivateQueue(queueId, { from: "item", queueItemId, time })` starts within one segment of `time`.

- [ ] **Step 1: Write failing tests** in `queuePlayhead.test.ts`:
  - `sessionStart item with time starts at that segment` — items `[a, b]`, b's video `[6,6,6]`, `{ from: "item", queueItemId: "b", time: 7 }` → `{ cursorQueueItemId: "a", startAt: { queueItemId: "b", videoId: "vb", segment: 1 } }`
  - `sessionStart item with time 0 or no time starts the song from 0` → `{ cursorQueueItemId: "a", startAt: null }`
  - `sessionStart item with time on a removed item skips it` → `{ cursorQueueItemId: "b", startAt: null }` (from `resumePoint`)
- [ ] **Step 2: Run** `npx tsx --test src/server/queuePlayhead.test.ts` — Expected: FAIL on the time case.
- [ ] **Step 3: Implement**: when `start.time` is set, return `resumePoint(queue.items, { queueItemId, videoId: item.videoId, time }, getVideo)`; otherwise today's behaviour (missing item still throws).
- [ ] **Step 4: Run** `npm test` — Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Start a queue at any song and time" -- src/types/viz.d.ts src/server/queuePlayhead.ts src/server/queuePlayhead.test.ts`

---

### Task 3: Preview playlist

**Files:**
- Create: `src/server/previewM3u8.ts` (pure), `src/server/previewM3u8.test.ts`
- Modify: `src/consts.ts` (`export const previewPath = "/preview"`), `src/server/server.ts` (route)

**Interfaces:**
- Consumes: `isAirable`, `encodedDuration` (Task 1); `hlsSegmentPath`, `pinnedTargetDuration` (server consts).
- Produces: `previewM3u8(items: QueueItem[], getVideo: (id: string) => Video | null | undefined): string`; `GET /preview/:queueId.m3u8` (404 for an unknown queue). Preview time of a point = `previewTime` (Task 1).

- [ ] **Step 1: Write failing tests**:
  - `lists airable items' encoded segments in order with a discontinuity between items` — items a (`[6,6]`), b removed, c (`[6,5]`): exactly four `#EXTINF` lines, `#EXT-X-DISCONTINUITY` once (before c's first segment), segment paths from `hlsSegmentPath`
  - `is a finished VOD playlist` — contains `#EXT-X-PLAYLIST-TYPE:VOD` and ends with `#EXT-X-ENDLIST`; `#EXT-X-TARGETDURATION` is `max(pinnedTargetDuration, ceil(longest))`
  - `a still-encoding video lists only its encoded segments`
- [ ] **Step 2: Run** `npx tsx --test src/server/previewM3u8.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** `previewM3u8` (header lines like `vizM3u8`, minus `EXT-X-START`; trailing comma on `#EXTINF`). Route in `server.ts` next to the `m3u8Path` route: `app.get(\`${previewPath}/:file\`, …)`, accept only `*.m3u8`, `await Promise.all([QueuesDb.read(), VideosDb.read()])`, `QueuesDb.getQueue(id)` → 404 if missing, else send with the same `Content-Type` and `Cache-Control: no-cache` as `/m3u8`. Add `previewPath` to the path check on line ~35 if that check governs CORS/logging for stream paths.
- [ ] **Step 4: Run** `npm test`; then with `npm run dev`, `curl -s http://127.0.0.1:$PORT/preview/<activeQueueId>.m3u8 | head` — Expected: tests pass; playlist starts `#EXTM3U` and ends `#EXT-X-ENDLIST`.
- [ ] **Step 5: Commit** `git commit -m "Finished preview playlist for each queue" -- src/consts.ts src/server/server.ts src/server/previewM3u8.ts src/server/previewM3u8.test.ts`

---

### Task 4: Jumps and the preview player

**Files:**
- Create: `src/composables/useJump.ts`, `src/components/PreviewPlayer.vue`
- Modify: `src/types/VizStore.d.ts`, `src/store.ts` (`previewPoint: QueuePoint | null = null`), `src/consts.ts` (`liveHoldBackSec = 24`), `src/components/VideoPlayer.vue` (mount `PreviewPlayer` over the player box)

**Interfaces:**
- Consumes: `planJump`, `previewTime`, `QueuePoint` (Task 1); `QueueStart` with `time` (Task 2); `previewPath` (Task 3); `useStreamRestart().startNewSession`; `onActivateQueue`; `sendControl`.
- Produces:
  - `useJump(): { jumping: Readonly<Ref<boolean>>; jumpTo(point: QueuePoint, opts?: { play?: boolean }): Promise<void> }` — `jumping` is module-level (shared). While `jumping` is true, `jumpTo` returns at once. Seekable end: host → the player's `seekable` end; remote → `listedEnd - liveHoldBackSec`. `seek` plan: host `el.currentTime = time` (+ `play()` if `opts.play`); remote `sendControl({ action: opts.play ? "playFrom" : "seek", time })`. `session` plan: `startNewSession(await onActivateQueue(point.queueId, { from: "item", queueItemId, time }))` (remotes: `startNewSession` already sends `restart`). Errors → error toast, like `Queue.vue`'s `playQueue`.
  - `store.previewPoint`: set by drags (Tasks 6–7), cleared on release/cancel.
  - `PreviewPlayer.vue`: muted, `playsinline` `<video>` absolutely filling the player box, visible only while `store.previewPoint` is set. Loads `new URL(\`${previewPath}/${queueId}.m3u8\`, store.appUrl)` when the point's queue differs from the loaded one or the queue's items changed; seeks with `fastSeek` (fallback `currentTime`) to `previewTime(queue.items, point)`; until `loadedmetadata`, or if `previewTime` is null, shows the song's thumbnail (`videoThumbnailUrl`) and title.
- [ ] **Step 1: Write the failing test** `planJump: a remote never plans a seek into the hold-back` in `queuePoint.test.ts` — listed end 60, `seekableEnd` 36 (60 − 24), a point at stream time 50 → `session`.
- [ ] **Step 2: Run** `npx tsx --test src/queuePoint.test.ts` — Expected: PASS already if Task 1 is right (the rule lives in the caller's `seekableEnd`); if it fails, fix `planJump`.
- [ ] **Step 3: Implement** `useJump`, `store.previewPoint`, `liveHoldBackSec`, `PreviewPlayer.vue`, and mount it in `VideoPlayer.vue` (inside the box, above the `<video>`/AirPlay placeholder, same aspect handling).
- [ ] **Step 4: Run** `npm test && npx vue-tsc --noEmit && npx eslint src/composables/useJump.ts src/components/PreviewPlayer.vue` — Expected: clean.
- [ ] **Step 5: Commit** `git commit -m "Jump to any queue point; preview player" -- <files above>`

---

### Task 5: Deleted songs: crossed off while in the stream, never played

**Files:**
- Modify: `src/store.telefunc.ts` (`onGetQueuesWithVideos`), `src/queuePoint.ts` (+ test), `src/composables/usePlayback.ts`, `src/components/App.vue`, `src/components/Queue.vue`, `src/components/QueueItemRow.vue`, `src/components/Library.vue`, `src/components/Guest.vue`
- Create: `src/composables/useSkipRemoved.ts`

**Interfaces:**
- Consumes: `useJump().jumpTo` (Task 4); `nextPoint`, `isAirable` (Task 1).
- Produces:
  - Payload: for the queue the current session belongs to (`PlayoutDb.session.queueId`), `onGetQueuesWithVideos` puts back, in queue order, removed items that have a `video` entry in `PlayoutDb.session.entries`, with `removed: true`. `QueuesDb.getQueueWithVideos` is unchanged (the downloader and other server code keep excluding removed items).
  - `visibleItems(items: QueueItemWithVideo[], ranges: PlayoutRange[]): QueueItemWithVideo[]` in `queuePoint.ts` — drops removed items whose id isn't in `ranges` (so crossed-off rows vanish on a new session without a refetch).
  - `removedSkipTarget(ranges: PlayoutRange[], items: AirableItem[], current: { range: PlayoutRange; time: number }, lookAheadSec = 0.3): { kind: "stream"; time: number } | { kind: "item"; point: ItemPoint } | null` — `items` include the crossed-off ones. Null unless the range under `current.time + lookAheadSec` is a video range of a removed item; else the start of the next listed video range whose item isn't removed, or, if none, `nextPoint(items, <that removed item's id>)` (which skips removed and errored items).
  - `useSkipRemoved()` — host only (called in `App.vue` beside `useHostControl`). Watches the current stream time together with the removed state of the current item (so deleting the playing song fires immediately) and jumps: `stream` → instant seek, `item` → `jumpTo({ queueId: active queue id, ...point })`. Ignored while `jumping`.
  - Rendering: `Queue.vue` iterates `visibleItems(...)`; `QueueItemRow` with `item.removed` shows the title struck through and dimmed, no scrub/click, no actions menu. `currentQueueItem` resolves crossed-off items, so `nowPlaying` never shows "Nothing playing" on released media.
  - Counts and totals that mean "songs in the queue" exclude removed: `Queue.vue` type counts and duration, `Library.vue` badge, `Guest.vue` list (guests never see crossed-off rows).

- [ ] **Step 1: Write failing tests** in `queuePoint.test.ts`:
  - `visibleItems keeps removed items only while they're in the ranges`
  - `removedSkipTarget: null on a kept song or filler`
  - `removedSkipTarget: next kept listed range` — `[video a, video x(removed), video b]`, current in x → `{ kind: "stream", time: b.start }`
  - `removedSkipTarget: looks ahead` — current at `x.start - 0.2` in a → same target
  - `removedSkipTarget: nothing later listed → next airable` — `[video a, video x(removed)]`, items `[a, x(removed), b]` → `{ kind: "item", point: { b, 0 } }` (also covers an ended stream replayed across a deleted song)
- [ ] **Step 2: Run** `npx tsx --test src/queuePoint.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** the above. Exclude removed ids from `trackStarts`; Task 1's helpers already treat removed items as not airable.
- [ ] **Step 4: Verify** `npm test && npx vue-tsc --noEmit`; by hand: delete the playing song (skips at once; row crossed off); pause 2 min, resume, delete a released song ahead (crossed off, skipped when reached); delete a song further down (row gone, no skip needed); press Play (crossed-off rows gone).
- [ ] **Step 5: Commit** `git commit -m "Deleted songs: crossed off while in the stream, never played" -- <files above>`

---

### Task 6: Transport: Next, Previous, seek bar

**Files:**
- Modify: `src/components/Seeker.vue`, `src/components/VideoPlayer.vue`, `src/composables/usePlayback.ts`, `src/composables/useHostControl.ts`

**Interfaces:**
- Consumes: `barPoint`, `nextPoint`, `previousPoint`, `streamTimeOf` (Task 1); `useJump`, `store.previewPoint` (Task 4).
- Produces:
  - `Seeker.vue` props `{ value: number; max: number; disabled: boolean }`; emits `preview: [time]` on `input`, `seek: [time]` on `change`. No clamping; shading = played | rest.
  - `usePlayback()` returns `nextTrack(): void`, `previousTrack(): void`, `canNext: ComputedRef<boolean>`, `canPrevious`, `seekBar(time: number): void` (jump), `previewBar(time: number): void` (sets `store.previewPoint`). Drop `nextTrackStart`. Current point = `barPoint(ranges, items, currentVideoTime)`; Next = `nextPoint(items, current.queueItemId)`; Previous = `previousPoint(items, current)`; each goes through `jumpTo`. On remotes `nextTrack`/`previousTrack` still send `next`/`previous`; `useHostControl` resolves them with the same functions.
- [ ] **Step 1: Write the failing test** `previousPoint: before the session's first song is still a target` in `queuePoint.test.ts` — items `[a, b, c]`, current `{ b, 1 }` with b the session's first listed range → `{ a, 0 }`.
- [ ] **Step 2: Run** `npx tsx --test src/queuePoint.test.ts` — Expected: PASS if Task 1's `previousPoint` uses queue order (not ranges); otherwise fix it.
- [ ] **Step 3: Implement** the above. `VideoPlayer.vue`: Next `:disabled="!canNext || noTv || jumping"`, Previous likewise; Seeker `@preview` → `previewBar` + local `dragTime` for the bar value and time display; `@seek` → `seekBar`, clear `dragTime` and `store.previewPoint`. Remove `sendSeek` use here.
- [ ] **Step 4: Verify**: `npm test && npx vue-tsc --noEmit`; then by hand in Safari (AirPlay off, then on): Next through a long song (one reload, lands on the next song); drag the bar past the released part (frames preview; exactly one reload on release); drag inside it (no reload); mash Next during a reload (one restart); drag onto Standby (lands on the next song).
- [ ] **Step 5: Commit** `git commit -m "Next, Previous and the seek bar reach the whole queue" -- <files above>`

---

### Task 7: Queue rows

**Files:**
- Modify: `src/components/QueueItemRow.vue`, `src/components/Queue.vue`

**Interfaces:**
- Consumes: `isAirable`, `encodedDuration` (Task 1); `useJump`, `store.previewPoint` (Task 4).
- Produces: `QueueItemRow` props gain `queueId: string`, drop `seekableEnd`. `Scrubber.scrubAt(clientX): boolean` (no `live`); `gesture.live` removed.
- Behaviour:
  - Reachable = `isAirable(item) ? encodedDuration(item.video) : 0`; `overUnseekable` and the striped fill use it. `toStreamTime`/`seekableEnd` no longer gate anything; `toItemTime` stays for the current row's played fill.
  - `scrubAt` sets `dragTime` and `store.previewPoint = { queueId, queueItemId: item.id, time }`; `commit` → `jumpTo(point)`; `release` clears `store.previewPoint`.
  - Click: current row → `jumpTo({ …, time: clicked item time }, { play: true })`; other rows (any queue) → `jumpTo({ …, time: 0 }, { play: true })`.
  - Touch/pen drags: unchanged gating (`canScrubRow`, cancel if the song changed before release); now they and mouse drags all commit on release. Mouse drags still roam across rows.
  - `Queue.vue`: pass `:queue-id="props.queue.id"`, drop `:seekable-end`.
  - Crossed-off rows (`item.removed`, Task 5) stay inert: reachable 0, no click, no scrub, and a mouse drag roaming onto one holds the last position.
- [ ] **Step 1: Update** `src/scrubGesture.test.ts` only if `scrubGesture.ts` changes (it shouldn't); run `npm test` — Expected: PASS.
- [ ] **Step 2: Implement** the behaviour above.
- [ ] **Step 3: Verify**: `npx vue-tsc --noEmit && npx eslint src/components/QueueItemRow.vue src/components/Queue.vue`; by hand in Safari: scrub a song far down the active queue (preview, one reload on release); click a row in another queue (it becomes the playing queue, starts at that song); mouse-drag a row in another queue (starts at the dragged point); touch-drag a non-playing row (nothing); pause 2 min, resume, delete a released song before it plays (skipped, no "Nothing playing").
- [ ] **Step 4: Commit** `git commit -m "Queue rows reach every encoded point of any queue" -- src/components/QueueItemRow.vue src/components/Queue.vue`

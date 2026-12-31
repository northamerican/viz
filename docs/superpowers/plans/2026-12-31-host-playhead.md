# Host Playhead Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Other devices show what's actually on the TV, using the host page's playhead reported to the server, with the channel clock as fallback.

**Architecture:** The host page (opened at 127.0.0.1/localhost) reports `{ sessionId, time, paused }` through a telefunction. The server keeps it in memory on a global and emits `playhead:write` over the existing events stream. Non-host pages fetch it and resolve a stream time with a pure function, which `usePlayback` uses instead of the page's own video time.

**Tech Stack:** Vue 3, telefunc, Express, Node's built-in test runner via `tsx --test`.

**Spec:** `docs/superpowers/specs/2026-12-31-host-playhead-design.md`

## Global Constraints

- No new dependencies. Tests run with `npm test` = `tsx --test "src/**/*.test.ts"`.
- Report every 5 s while open, plus on `play`, `pause`, `seeked`; a "gone" report on `pagehide`.
- A host report is valid only if: same session id as the current playout, not gone, and age < 5 min (300000 ms).
- Server state is in memory only (never written to disk), on `globalThis`, because telefunc and HTTP load separate module instances.
- Ages are measured on the server (`ageMs`) and extended on the client with the client's own elapsed time; never compare client and server wall clocks.

## Review Focus

- Play pressed on host (new session) → the old report is ignored until a new one arrives; pages fall back to the clock, not a time from the old session. (Task 1 test)
- Host tab closed → "gone" → pages fall back to the channel clock immediately. (Task 1 test)
- Host paused for minutes → other pages stay on the paused time, no drift. (Task 1 test)
- Host tab in the background, no report for > 5 min → fall back to the clock. (Task 1 test)
- Server just restarted (no report, no clock yet) → "nothing playing", no crash. (Task 1 test: returns null)

---

### Task 1: Pure stream-time resolver + test script

**Files:**
- Create: `src/playhead.ts`
- Test: `src/playhead.test.ts`
- Modify: `package.json` (add `"test": "tsx --test \"src/**/*.test.ts\""`)

**Interfaces:**
- Produces (in `src/playhead.ts`):
  - `type PlayheadReport = { sessionId: string; time: number; paused: boolean; gone: boolean }`
  - `type ServedPlayhead = PlayheadReport & { ageMs: number }` (as returned by the server)
  - `type ReceivedPlayhead = ServedPlayhead & { receivedAt: number }` (client stamps `receivedAt` with `Date.now()` on arrival)
  - `type ReceivedClock = { sessionId: string; time: number; ageMs: number; receivedAt: number }`
  - `const hostReportMaxAgeMs = 300000`
  - `function resolveStreamTime(sessionId: string | null, host: ReceivedPlayhead | null, clock: ReceivedClock | null, now: number): number | null`

- [ ] **Step 1: Write the failing tests** in `src/playhead.test.ts` (`node:test` + `node:assert/strict`). With `now = 10_000`:
  - `uses host time, extrapolated while playing`: host `{sessionId:"s", time:100, paused:false, gone:false, ageMs:1000, receivedAt:9_000}` → `102`
  - `does not advance a paused host`: same but `paused:true`, `ageMs: 200_000` → `100`
  - `ignores host from another session`: host sessionId `"old"`, clock `{sessionId:"s", time:50, ageMs:0, receivedAt:10_000}` → `50`
  - `ignores a gone host`: `gone:true`, same clock → `50`
  - `ignores a stale host`: `ageMs: 299_500, receivedAt: 9_000` (total 300.5 s) → clock `50`
  - `extrapolates the clock`: clock `{time:50, ageMs:2000, receivedAt:9_000}`, no host → `53`
  - `ignores a clock from another session` → `null`
  - `returns null with nothing` (`sessionId` null, or no host and no clock) → `null`
- [ ] **Step 2:** Add the `test` script, run `npm test`. Expected: FAIL (module not found).
- [ ] **Step 3:** Implement `resolveStreamTime` and types in `src/playhead.ts`. Elapsed = `ageMs + (now - receivedAt)`.
- [ ] **Step 4:** Run `npm test`. Expected: 8 passing.
- [ ] **Step 5:** Commit `src/playhead.ts src/playhead.test.ts package.json`: "Resolve the stream time from the host playhead or the channel clock".

### Task 2: Server state, telefunctions, event, clock in playout

**Files:**
- Create: `src/server/hostPlayhead.ts`
- Create: `src/Playhead.telefunc.ts`
- Modify: `src/types/globals.d.ts` (declare `var vizHostPlayhead: { report: PlayheadReport; receivedAt: number } | undefined`)
- Modify: `src/consts.ts` (add `"playhead:write"` to `serverEventNames`)
- Modify: `src/store.telefunc.ts` (`onGetPlayout` also returns `clock: { sessionId, time, ageMs } | null`)
- Modify: `src/types/viz.d.ts` (`PlayoutSummary` stays; add `type PlayoutWithClock = PlayoutSummary & { clock: { sessionId: string; time: number; ageMs: number } | null }`)

**Interfaces:**
- Consumes: `PlayheadReport`, `ServedPlayhead` from Task 1.
- Produces:
  - `src/server/hostPlayhead.ts`: `setHostPlayhead(report: PlayheadReport): void` (stores with `Date.now()`, emits `vizEventEmitter.emit("playhead:write")`), `getHostPlayhead(): ServedPlayhead | null`.
  - `src/Playhead.telefunc.ts`: `onReportPlayhead(report: PlayheadReport): Promise<void>`, `onGetPlayhead(): Promise<ServedPlayhead | null>`.
  - `onGetPlayout(): Promise<PlayoutWithClock>`. `clock.time` = `session.clock`, `ageMs` = `Date.now() - session.clockAt`; null if either is undefined.

- [ ] **Step 1:** Implement the above. `onReportPlayhead` validates shape (string sessionId, finite time ≥ 0, booleans) and ignores anything else.
- [ ] **Step 2:** Run `npx vue-tsc --noEmit`. Expected: no new errors.
- [ ] **Step 3:** No runtime check yet (nothing reports until Task 3); the end-to-end check is Task 4 Step 4.
- [ ] **Step 4:** Commit: "Keep the host playhead on the server".

### Task 3: Host reports its playhead

**Files:**
- Create: `src/composables/useReportPlayhead.ts`
- Modify: `src/helpers.ts` (add `export const isHostPage = () => ["127.0.0.1", "localhost", "::1", "[::1]"].includes(location.hostname)`)
- Modify: `src/components/App.vue` (call `useReportPlayhead()` when `isHostPage()`)

**Interfaces:**
- Consumes: `onReportPlayhead` (Task 2), `store.videoEl`, `store.playout.sessionId`.
- Produces: `useReportPlayhead(): void`.

- [ ] **Step 1:** Implement: on `play`, `pause`, `seeked` of `store.videoEl` and every 5000 ms, send `{ sessionId: store.playout.sessionId, time: el.currentTime, paused: el.paused, gone: false }` (skip when no playout or no element). Re-attach when `store.videoEl` changes. On `pagehide`, send the same with `gone: true`. Clean up on unmount.
- [ ] **Step 2:** `npx vue-tsc --noEmit`. Expected: no new errors.
- [ ] **Step 3:** Commit: "Report the host page's playhead".

### Task 4: Non-host pages follow the host; caption fix

**Files:**
- Modify: `src/types/VizStore.d.ts` (store gains `hostPlayhead: ReceivedPlayhead | null`, `clock: ReceivedClock | null`, method `updatePlayhead()`)
- Modify: `src/store.ts` (`updatePlayout` stores `clock` with `receivedAt: Date.now()`; `updatePlayhead` calls `onGetPlayhead` and stamps `receivedAt`)
- Modify: `src/vizEventListener.ts` (map `"playhead:write"` → `"updatePlayhead"`)
- Modify: `src/components/App.vue` (on mount, non-host pages call `store.updatePlayhead()`)
- Modify: `src/composables/usePlayback.ts`
- Modify: `src/components/VideoPlayer.vue` (caption)

**Interfaces:**
- Consumes: `resolveStreamTime` (Task 1), `onGetPlayhead` / `onGetPlayout` (Task 2), `isHostPage` (Task 3).

- [ ] **Step 1:** In `usePlayback`, add `positionTime`: on the host page, `currentVideoTime`; otherwise `resolveStreamTime(store.playout?.sessionId ?? null, store.hostPlayhead, store.clock, now.value) ?? currentVideoTime`, where `now` is a ref updated every 1000 ms (interval cleared in `onScopeDispose`). Use `positionTime` in `currentRange`, and return it. Keep `currentVideoTime` for seeking/controls.
- [ ] **Step 2:** `VideoPlayer.vue`: only the filler branch shows "Filler between videos"; a track with no artists shows an empty line. Do this by having `nowPlaying` return `artists: "Filler between videos"` for filler and the template render `nowPlaying.artists` as is.
- [ ] **Step 3:** `npm test` and `npx vue-tsc --noEmit`. Expected: tests pass, no new errors.
- [ ] **Step 4:** Manual check with `npm run server`, host Safari at `http://127.0.0.1:1989` playing, iPhone at `http://192.168.68.112:1989`:
  - iPhone, without pressing play, shows the same song as the host.
  - Host jumps back two songs → iPhone title and queue highlight follow within ~2 s.
  - Host closes its tab → iPhone falls back to the live song from the clock.
- [ ] **Step 5:** Commit: "Show what's on the TV on other devices".

# Guest Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Non-Mac devices opening `/` get a bare guest page: now playing with progress, an add-by-link form, and the upcoming queue.

**Architecture:** A second Vite entry (`guest.html` → `src/guest.ts` → `Guest.vue`) reusing the store, live updates, `usePlayback` and the add-by-link form. An Express middleware rewrites `/` to `/guest.html` for non-loopback requests.

**Tech Stack:** Vue 3 + Nuxt UI, Vite multi-page, Express, `tsx --test`.

**Spec:** `docs/superpowers/specs/2026-12-31-guest-page-design.md`

## Global Constraints

- Loopback = `127.0.0.1`, `::1`, `::ffff:127.0.0.1`. Only `GET /` and `GET /index.html` are rewritten.
- Guest page: no video element, no seek/play/AirPlay, no accounts/settings, no remove/reorder.
- Up next hides interstitials and items that won't air (`removed`, `error`, `video.error`), same rule as `src/server/playout.ts`.
- No new dependencies.

## Review Focus

- Host previewing `/guest.html` at 127.0.0.1 → follows the host playhead, not time 0. (Task 2 rule + test)
- No host report and no clock → "Nothing playing", not the first queue item. (Task 2 test)
- Nothing current (standby) → up next starts after the last item that aired, not from the top. (Task 2 test)
- Long queue on a phone → the page scrolls (body is `overflow: hidden` app-wide). (Task 3 manual)
- `/events`, `/m3u8`, `/hls`, `/_telefunc` from guests are not rewritten. (Task 1 test: only `/` and `/index.html`)

---

### Task 1: Routing + second entry

**Files:** Create `src/server/guestRouting.ts`, `src/server/guestRouting.test.ts`, `guest.html`, `src/guest.ts`, `src/components/Guest.vue` (placeholder); modify `src/server/server.ts`, `vite.config.ts`.

**Interfaces:** `isLoopbackAddress(address: string | undefined): boolean`; `guestRewrite(path: string, remoteAddress: string | undefined): string | null` (returns `"/guest.html"` or null).

- [ ] Tests: loopback forms true; LAN IPv4/IPv6-mapped false; undefined false. Rewrite: `/` and `/index.html` from LAN → `/guest.html`; from loopback → null; `/events`, `/m3u8`, `/_telefunc`, `/src/main.ts`, `/guest.html` from LAN → null.
- [ ] RED → implement → GREEN. Middleware in server.ts before Vite/static: `GET` only, sets `req.url`. `vite.config.ts` `build.rollupOptions.input` = `{ main: "index.html", guest: "guest.html" }`.
- [ ] Commit.

### Task 2: Guest data helpers + usePlayback rule

**Files:** Create `src/guestQueue.ts`, `src/guestQueue.test.ts`; modify `src/composables/usePlayback.ts`.

**Interfaces:**
- `itemProgress(ranges: PlayoutRange[], queueItemId: string, time: number, duration: number): { elapsed: number; duration: number }` — elapsed through the item's video ranges (same mapping as QueueItemRow's `toItemTime`), duration = max(video duration, released).
- `upNext(items: QueueItemWithVideo[], ranges: PlayoutRange[], currentItemId: string | null, time: number | null): QueueItemWithVideo[]`.
- `usePlayback`: follows the host when the page is not the host **or has no player** (`!store.videoEl`); with no player and nothing resolved, position is `NaN` (no range matches → nothing playing).

- [ ] Tests: progress across two ranges split by filler; before/after; up next after current; skips interstitials/removed/errored; nothing current → after the last video range that started at or before `time`; nothing aired → all airable songs.
- [ ] RED → implement → GREEN. `npx vue-tsc --noEmit` clean. Commit.

### Task 3: Guest page UI + shared add form

**Files:** Create `src/components/AddLinkForm.vue`; modify `src/components/AddLink.vue` (popover wraps the form, closes on `added`), `src/components/Guest.vue`.

**Interfaces:** `AddLinkForm` props `{ queueId?: string; autofocus?: boolean }`, emits `added`.

- [ ] `Guest.vue`: UApp; scroll container `h-full overflow-y-auto`; column `max-w-lg mx-auto p-4 gap-4`; header (logo + `UColorModeButton`); now-playing card (thumbnail or logo, title/artist via `nowPlayingText`, progress bar + `m:ss / m:ss` via `itemProgress`/`formatDuration`; "Standby" / "Nothing playing"); `AddLinkForm` inline; "Up next" list of `ListItem` rows (title, artists, state icon) via `upNext`; empty state "Nothing queued — add a song above". On mount: `updateAppUrl`, `updatePlayout`, `updateQueues`, `updatePlayhead`, `vizEventListener()` (closed on unmount).
- [ ] `npx vue-tsc --noEmit`, lint clean, `npm test` green. Commit.
- [ ] Manual (needs server restart): phone at LAN IP gets guest page; Mac gets full app; `/guest.html` on Mac previews; add a link from phone; now playing follows host rewind.

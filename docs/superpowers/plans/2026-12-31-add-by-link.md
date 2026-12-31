# Add by Link Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Paste a YouTube video link or Spotify track link into the host's Queue panel and it's added to the end of the queue.

**Architecture:** A pure parser turns a link into `{ player, id }`. A telefunction resolves metadata on the server (YouTube `videos.list`; Spotify `/v1/tracks` with an app token from the client-credentials grant) and adds a normal `track` item through `onAddItemsToQueue`, so interstitials weave in as for hand adds. A standalone `AddLink.vue` popover (reused later by the guest page) calls it.

**Tech Stack:** Vue 3 + Nuxt UI, telefunc, googleapis, axios, `tsx --test`.

**Spec:** `docs/superpowers/specs/2026-12-31-add-by-url-design.md`

## Global Constraints

- No new dependencies. Item: `type: "track"`, `playlistId: null`, `accountId: null`, `track.player` = link's service, `track.playerUrl` = canonical link, `addedAt: Date.now()`.
- YouTube: `track.id` = `track.videoId` = video id, name = video title, artists = `[channel title]`.
- Spotify: `track.id` = Spotify id, name/artists from the API, `videoId` empty (downloader searches).
- Errors shown to the user: "Not a YouTube or Spotify track link", "Video not found", "Track not found".

## Review Focus

- Links with extra params / timestamps / playlist context (`watch?v=ID&list=…&t=30`, `youtu.be/ID?si=…`, `open.spotify.com/intl-de/track/ID?si=…`) → the right id. (Task 1 tests)
- Spotify album/playlist/artist links and YouTube channel/playlist-only links → rejected with the message, not mis-added. (Task 1 tests)
- Pasted text with surrounding spaces → still parsed. (Task 1 test)
- Deleted/private YouTube video or bad Spotify id → error toast, nothing added. (Task 2 manual smoke)
- "Go to Playlist" on a link-added item → disabled, not a broken load. (Task 3)

---

### Task 1: Link parser

**Files:** Create `src/mediaLink.ts`, Test `src/mediaLink.test.ts`

**Interfaces:** Produces `type MediaLink = { player: "youtube" | "spotify"; id: string }`, `parseMediaLink(text: string): MediaLink | null`, `mediaLinkUrl(link: MediaLink): string` (canonical: `https://www.youtube.com/watch?v=ID`, `https://open.spotify.com/track/ID`).

- [ ] Tests: youtube.com/watch?v= (with `&list`, `&t`), m./music.youtube.com, youtu.be (with `?si`), /shorts/ID, /embed/ID; open.spotify.com/track/ID, /intl-xx/track/ID?si=, spotify:track:ID; trims spaces; rejects spotify album/playlist, youtube playlist-only/channel, other hosts, garbage; canonical URLs.
- [ ] Run `npm test` → FAIL (module missing). Implement. Run → PASS. Commit.

### Task 2: Server resolve + telefunction

**Files:** Create `src/server/players/spotifyApp.ts`, `src/components/AddLink.telefunc.ts`; modify `src/server/sources/youtube.ts` (export `getVideoTitle(videoId): Promise<{ name: string; channel: string } | null>`).

**Interfaces:**
- `spotifyAppTrack(id: string): Promise<{ name: string; artists: string[] } | null>` (token cached until expiry; 400/404 → null).
- `onAddLinkToQueue(queueId: string | undefined, text: string): Promise<{ ok: true; name: string } | { ok: false; error: string }>`.

- [ ] Implement; `npx vue-tsc --noEmit` clean; smoke-test resolvers with a script (real video, bogus video, real track, bogus track). Commit.

### Task 3: AddLink popover in the Queue header

**Files:** Create `src/components/AddLink.vue`; modify `src/components/Queue.vue`.

- [ ] `AddLink.vue` props `{ queueId?: string }`: "+" button → `UPopover` with `UInput` (placeholder "Paste a YouTube or Spotify link") and Add button; Enter submits; loading state; success toast "Added to queue" + name and clears/closes; error toast with message.
- [ ] Queue header: `<AddLink :queue-id="props.queue.id" />` before the refresh button. "Go to Playlist" disabled when `!queueItem.playlistId`.
- [ ] `npx vue-tsc --noEmit`, lint clean. Commit.

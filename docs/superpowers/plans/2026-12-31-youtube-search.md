# YouTube Search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Type words in the "Add a song" box, see YouTube results, tap one to queue it.
**Architecture:** A pure parser turns yt-dlp's `--flat-playlist -J` output into results. A telefunc runs yt-dlp and returns them. AddLinkForm searches when the text isn't a link, and adds a tapped result through the existing `onAddLinkToQueue`.
**Tech Stack:** Vue 3 + Nuxt UI, telefunc, yt-dlp via youtube-dl-exec, node:test via tsx.
**Spec:** docs/superpowers/specs/2026-12-31-youtube-search-design.md

## Global Constraints
- No new dependencies. Format with `npx eslint --fix`. No API quota is spent on searching.

## Review Focus
- Live, upcoming or unknown-length entries are dropped.
- Malformed or empty yt-dlp output gives `[]`, not a throw.
- Blank or whitespace-only search text runs no process.
- A query starting with `-` can't be read by yt-dlp as an option (it's passed as `ytsearch8:<q>`, one argv entry, never through a shell).
- A stale search's results never overwrite a newer search's results.

### Task 1: Parse search results
**Files:** Create `src/videoSearch.ts`, `src/videoSearch.test.ts`
**Produces:** `type VideoResult = { id: string; title: string; channel: string; duration: number; thumbnail: string }`; `parseSearchResults(json: unknown, limit = 8): VideoResult[]`; `searchTarget(query: string): string | null` → `ytsearch8:<trimmed>` or null if blank.
- Tests: keeps a normal entry with thumbnail `https://i.ytimg.com/vi/<id>/mqdefault.jpg`; drops `is_live`/`is_upcoming`/null duration; drops ids that aren't 11 characters; caps at the limit; `null`, `{}` and `{entries: "x"}` → `[]`; a missing channel falls back to uploader, then to ""; `searchTarget("  ")` → null; `searchTarget(" a b ")` → "ytsearch8:a b".

### Task 2: Server search
**Files:** Modify `src/server/sources/youtube.ts` (add `searchVideos(query): Promise<VideoResult[]>`, exported on `youtube`); create `src/components/VideoSearch.telefunc.ts` with `onSearchVideos(query: string): Promise<{ results: VideoResult[] } | { error: string }>`.
- execFile `ytDlpPath` with `[target, "--flat-playlist", "-J", "--no-warnings"]`, timeout 20000. Blank text → `{results: []}` without spawning. Failure → log, then `{error: "Search failed, try again"}`. Reach YouTube through `SettingsDb.source` (import cycle).
- Verify: a scratch call to `onSearchVideos("daft punk one more time")` returns 1 to 8 results.

### Task 3: Search in the add form
**Files:** Modify `src/components/AddLinkForm.vue`, `src/components/AddLink.vue` (tooltip/aria "Add a song").
- On submit: if `parseMediaLink(text)` → existing add. Else call `onSearchVideos`, tagged with a request counter so stale replies are ignored, and show results below the box (thumbnail, title, channel · `formatDuration`). Tapping a result → `onAddLinkToQueue(queueId, "https://youtu.be/<id>")`, the same toasts, then clear the text and results, and emit `added`.
- Verify: `npx vue-tsc --noEmit` clean; `npm test` green; headless screenshot of /guest.html after a search.

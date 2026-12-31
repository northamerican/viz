# Add to queue by URL — design

## Intent
Add a single video to the queue by pasting a link, without signing in to an account or browsing a
playlist. It comes first because the upcoming guest page will reuse it: guests can't sign in
(OAuth redirects only work on 127.0.0.1 or HTTPS), so a pasted link is how they'll add things.

## Goals
- Paste a **YouTube video link** → that exact video is added.
- Paste a **Spotify track link** → the track is added and its video is found on YouTube, the same
  way tracks from playlists are.
- The add-by-URL box is a standalone component, so the guest page can reuse it as is.

## Non-goals (for now)
- Playlist links (YouTube or Spotify), albums, search by text.
- Guest page, host-only routing (next piece of work).
- Choosing where in the queue the item goes: it's added at the end.

## Approaches
1. **Server resolves the URL (picked).** A new server function takes the queue and the link,
   works out the metadata, and adds a normal queue item through the existing hand-add path, so
   interstitials are woven in the same way. One place to parse links; the guest page gets it for free.
2. Client parses the link and calls the existing `onAddItemsToQueue` with a made-up track. Rejected:
   the client can't fetch Spotify metadata without exposing keys, and the guest page would
   duplicate the parsing.
3. Treat a link as a one-item "playlist" reference. Rejected: playlist references are re-polled for
   new tracks and are tied to accounts. That's the wrong model for a one-off add.

## Design
- **UI (main interface):** a "+" button in the Queue panel header opens a small popover with a
  URL field and an Add button. It adds to the queue that's open, shows an "Added to queue" toast
  with the title, or an error toast ("Not a YouTube or Spotify track link", "Video not found").
- **Server:** `onAddUrlToQueue(queueId, url)`:
  - YouTube: `youtube.com/watch?v=`, `youtu.be/`, `music.youtube.com/watch?v=`, `/shorts/`,
    `m.youtube.com`. Looks the video up with `videos.list` (about 1 unit of quota): the title
    becomes the track name and the channel becomes the artist. `track.videoId` is set, so the
    downloader skips search.
  - Spotify: `open.spotify.com/track/<id>` (with or without `intl-xx/`) and `spotify:track:<id>`.
    Gets an app token with the client-credentials grant (the app keys in `.env`, no user login,
    token cached until it expires) and calls `GET /v1/tracks/<id>` for name and artists.
    `videoId` is left empty, so the downloader searches YouTube as usual.
  - Item: `type: "track"`, `playlistId: null`, `accountId: null`, `track.player` = the link's
    service, `track.playerUrl` = the canonical link.
- **Queue item menu:** "Go to Playlist" is disabled for items with no playlist.

## Risks
- Spotify has been restricting developer-mode apps. If `/v1/tracks` refuses client-credentials
  tokens, fall back to Spotify's public oEmbed (title only) and search YouTube by that title.

## Left to the builder
Exact popover layout and copy; URL-parsing helper placement; error wording.

# YouTube search when adding a song — design

## Why
Guests shouldn't have to leave viz, open YouTube, copy a link and paste it back. They should type a song name and tap a result.

## Approaches
- **Search through the YouTube Data API (`search.list`).** Official and reliable, but each search costs 100 of the 10,000 daily quota units (about 100 searches a day), and it shares that budget with the Spotify-to-video lookups the app already does. Rejected.
- **Search through yt-dlp (`ytsearchN:`), the downloader the app already uses (chosen by the user).** No quota. About 1.7 s per search. It can break when YouTube changes; the fix is updating yt-dlp.
- **An iPhone Share-sheet shortcut.** No copying, but each guest has to install it, and it's iPhone only. Possible later, on top of search.
- **Spotify search.** Easy with the app token, but a Spotify track plays on the TV as a YouTube video anyway. Skipped for now.

## Design
- The "Add a song" box (on the guest page, and in the host's **+** popover) takes either a link or search words. Placeholder: "Search YouTube or paste a link".
- If the text is a YouTube or Spotify link, it's added exactly as now.
- Otherwise, submitting searches YouTube with `yt-dlp "ytsearch8:<words>" --flat-playlist -J`. Up to 8 results appear under the box, each with a thumbnail, title, channel and length.
- Live streams and premieres (no length, or `live_status` set to `is_live` / `is_upcoming`) are left out.
- Tapping a result adds it to the end of the queue through the existing add-by-link path. This costs 1 quota unit (`videos.list`) and keeps the same checks and toasts. The results then clear.
- A failed search shows a toast: "Search failed, try again".

## Left to the builder
- Thumbnail URL: `https://i.ytimg.com/vi/<id>/mqdefault.jpg`, built from the id. The search results' own URLs carry signed query strings.
- Search timeout: 20 s.

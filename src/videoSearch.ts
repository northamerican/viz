/** A YouTube search result that can be queued. */
export type VideoResult = {
  id: string;
  title: string;
  channel: string;
  duration: number;
  thumbnail: string;
};

export const searchResultLimit = 8;

const videoIdPattern = /^[\w-]{11}$/;
const notYetAired = ["is_live", "is_upcoming"];

/** yt-dlp's argument for a YouTube search, or null for blank words. */
export function searchTarget(query: string): string | null {
  const words = String(query ?? "").trim();
  return words ? `ytsearch${searchResultLimit}:${words}` : null;
}

/**
 * Turn `yt-dlp ytsearchN: --flat-playlist -J` output into queueable videos,
 * dropping live streams, premieres and anything without a length.
 */
export function parseSearchResults(
  json: unknown,
  limit = searchResultLimit
): VideoResult[] {
  const entries = (json as { entries?: unknown })?.entries;
  if (!Array.isArray(entries)) return [];

  const results: VideoResult[] = [];
  for (const raw of entries) {
    if (!raw || typeof raw !== "object") continue;
    const e = raw as Record<string, unknown>;
    if (typeof e.id !== "string" || !videoIdPattern.test(e.id)) continue;
    if (notYetAired.includes(e.live_status as string)) continue;
    if (typeof e.duration !== "number" || !(e.duration > 0)) continue;

    results.push({
      id: e.id,
      title: typeof e.title === "string" ? e.title : "",
      channel: String(e.channel ?? e.uploader ?? ""),
      duration: e.duration,
      thumbnail: `https://i.ytimg.com/vi/${e.id}/mqdefault.jpg`,
    });
    if (results.length >= limit) break;
  }
  return results;
}

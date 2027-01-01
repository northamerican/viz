/** A YouTube search result that can be queued. */
export type VideoResult = {
  id: string;
  title: string;
  channel: string;
  duration: number;
  thumbnail: string;
};

export const searchResultLimit = 8;
/** Fetched to choose the shown results from: more room for re-ranking, and
 * about as fast (YouTube sends ~20 results a page). */
export const searchFetchCount = 20;

const videoIdPattern = /^[\w-]{11}$/;
const notYetAired = ["is_live", "is_upcoming"];

/** yt-dlp's argument for a YouTube search, or null for blank words. */
export function searchTarget(query: string): string | null {
  const words = String(query ?? "").trim();
  return words ? `ytsearch${searchFetchCount}:${words}` : null;
}

type Candidate = VideoResult & {
  position: number;
  verified: boolean;
  views: number;
};

// Titles that usually aren't the song itself. Each pattern counts against a
// result only if the search words don't match it too (so a search for
// "... lyrics" or "... piano tutorial" gets what it asks for).
const notTheSong: [pattern: RegExp, penalty: number][] = [
  [/\blyrics?\b/, 5],
  [/\b(slowed|reverb|sped ?up|nightcore|8d|bass ?boosted)\b/, 6],
  [/\b(karaoke|instrumental)\b/, 5],
  [/\b(tutorial|lessons?|how to play|chords|tabs)\b/, 6],
  [/\breact(s|ion|ing)?\b/, 6],
  [/\b(one|1|10) ?hours?\b|\bloop(ed)?\b|\bextended\b/, 6],
  [/\bcover\b/, 3],
  [/\bfull album\b/, 4],
];
const officialTitle =
  /\bofficial (music )?(video|audio|visualizer)\b|\bm\/?v\b|\(video\)/;
const officialChannel = /vevo$| - topic$|official/;

// Fancy Unicode letters ("𝙎𝙡𝙤𝙬𝙚𝙙") fold to plain ones.
const plain = (text: string) => text.normalize("NFKC").toLowerCase();

/**
 * How likely a result is to be the song's music video. Starts from YouTube's
 * own order (a point per place), then nudges by channel, title, length and
 * views.
 */
function score(c: Candidate, query: string): number {
  const title = plain(c.title);
  const channel = plain(c.channel);
  let points = -c.position;
  if (c.verified) points += 3;
  if (officialChannel.test(channel)) points += 3;
  if (officialTitle.test(title)) points += 3;
  for (const [pattern, penalty] of notTheSong) {
    if (pattern.test(title) && !pattern.test(query)) points -= penalty;
  }
  if (c.duration >= 90 && c.duration <= 600) points += 2;
  else if (c.duration > 900) points -= 5;
  else if (c.duration < 60) points -= 3;
  points += Math.log10(c.views + 1) / 2;
  return points;
}

/**
 * Turn `yt-dlp ytsearchN: --flat-playlist -J` output into queueable videos,
 * dropping live streams, premieres and anything without a length, and
 * putting the likeliest music videos for the search words first.
 */
export function parseSearchResults(
  json: unknown,
  { query = "", limit = searchResultLimit } = {}
): VideoResult[] {
  const entries = (json as { entries?: unknown })?.entries;
  if (!Array.isArray(entries)) return [];

  const candidates: Candidate[] = [];
  for (const raw of entries) {
    if (!raw || typeof raw !== "object") continue;
    const e = raw as Record<string, unknown>;
    if (typeof e.id !== "string" || !videoIdPattern.test(e.id)) continue;
    if (notYetAired.includes(e.live_status as string)) continue;
    if (typeof e.duration !== "number" || !(e.duration > 0)) continue;

    candidates.push({
      id: e.id,
      title: typeof e.title === "string" ? e.title : "",
      channel: String(e.channel ?? e.uploader ?? ""),
      duration: e.duration,
      thumbnail: `https://i.ytimg.com/vi/${e.id}/mqdefault.jpg`,
      position: candidates.length,
      verified: e.channel_is_verified === true,
      views: typeof e.view_count === "number" ? e.view_count : 0,
    });
  }

  const words = plain(String(query ?? ""));
  return candidates
    .map((c) => ({ c, points: score(c, words) }))
    .sort((a, b) => b.points - a.points || a.c.position - b.c.position)
    .slice(0, limit)
    .map(({ c: { id, title, channel, duration, thumbnail } }) => ({
      id,
      title,
      channel,
      duration,
      thumbnail,
    }));
}

const ipv4Pattern = /^\d{1,3}(\.\d{1,3}){3}$/;

/**
 * Where a preview can load public/embed.html from, best first. YouTube
 * refuses embeds on pages opened by a private IP, so from one (how guests
 * reach viz) the player goes under a hostname for the same machine: its .local
 * name (no outside service; needs the phone to resolve .local), then an
 * sslip.io name (public DNS that answers with the IP in the name).
 */
export function previewEmbedUrls(
  pageUrl: string,
  localName: string | null,
  videoId: string
): string[] {
  const page = new URL(pageUrl);
  const at = (hostname: string) => {
    const url = new URL(`/embed.html?v=${videoId}`, page);
    url.hostname = hostname;
    return url.href;
  };
  if (!ipv4Pattern.test(page.hostname)) return [at(page.hostname)];
  const sslip = `${page.hostname.replaceAll(".", "-")}.sslip.io`;
  return localName ? [at(localName), at(sslip)] : [at(sslip)];
}

import type { NewQueueItem } from "Viz";

export type MediaLink = { player: "youtube" | "spotify"; id: string };

const youtubeId = /^[\w-]{11}$/;
const spotifyId = /^[A-Za-z0-9]{22}$/;
const youtubeHosts = [
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
];

const asLink = (player: MediaLink["player"], id: string | null | undefined) =>
  id && (player === "youtube" ? youtubeId : spotifyId).test(id)
    ? { player, id }
    : null;

/** A YouTube video or Spotify track from a pasted link, or null. */
export function parseMediaLink(text: string): MediaLink | null {
  const trimmed = text.trim();

  const uri = trimmed.match(/^spotify:track:(\w+)$/);
  if (uri) return asLink("spotify", uri[1]);

  let url: URL;
  try {
    url = new URL(
      /^https?:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`
    );
  } catch {
    return null;
  }
  const [first, second] = url.pathname.split("/").filter(Boolean);

  if (url.hostname === "youtu.be") return asLink("youtube", first);
  if (youtubeHosts.includes(url.hostname)) {
    if (first === "watch") return asLink("youtube", url.searchParams.get("v"));
    if (["shorts", "embed", "live"].includes(first))
      return asLink("youtube", second);
    return null;
  }
  if (url.hostname === "open.spotify.com") {
    // Optional locale prefix: /intl-de/track/ID
    const parts = url.pathname.split("/").filter(Boolean);
    const [kind, id] = parts[0]?.startsWith("intl-") ? parts.slice(1) : parts;
    return kind === "track" ? asLink("spotify", id) : null;
  }
  return null;
}

export function mediaLinkUrl({ player, id }: MediaLink) {
  return player === "youtube"
    ? `https://www.youtube.com/watch?v=${id}`
    : `https://open.spotify.com/track/${id}`;
}

/** A hand-added track item for a link. YouTube links carry their video. */
export function linkQueueItem(
  link: MediaLink,
  { name, artists }: { name: string; artists: string[] },
  addedAt: number
): NewQueueItem {
  return {
    track: {
      id: link.id,
      artists,
      name,
      player: link.player,
      playerUrl: mediaLinkUrl(link),
      ...(link.player === "youtube" && { videoId: link.id }),
      addedAt,
    },
    videoId: null,
    removed: false,
    playlistId: null,
    type: "track",
    accountId: null,
  };
}

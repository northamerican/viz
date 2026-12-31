import { linkQueueItem, parseMediaLink } from "../mediaLink";
import { SettingsDb } from "../server/db/SettingsDb";
import { spotifyAppTrack } from "../server/players/spotifyApp";
import { onAddItemsToQueue } from "./Playlist.telefunc";

type AddLinkResult = { ok: true; name: string } | { ok: false; error: string };

/** Add a pasted YouTube video or Spotify track link to the end of a queue. */
export async function onAddLinkToQueue(
  queueId: string | undefined,
  text: string
): Promise<AddLinkResult> {
  const link = parseMediaLink(String(text ?? ""));
  if (!link) return { ok: false, error: "Not a YouTube or Spotify track link" };

  try {
    let meta: { name: string; artists: string[] };
    if (link.player === "youtube") {
      const video = await SettingsDb.source.getVideoTitle(link.id);
      if (!video) return { ok: false, error: "Video not found" };
      meta = { name: video.name, artists: [video.channel] };
    } else {
      const track = await spotifyAppTrack(link.id);
      if (!track) return { ok: false, error: "Track not found" };
      meta = track;
    }
    await onAddItemsToQueue(queueId, [linkQueueItem(link, meta, Date.now())]);
    return { ok: true, name: meta.name };
  } catch (error) {
    console.error(`Adding ${text} failed:`, error);
    return { ok: false, error: "Couldn't add that link, try again" };
  }
}

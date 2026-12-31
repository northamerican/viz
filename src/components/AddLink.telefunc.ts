import { linkQueueItem, linkVideoError, parseMediaLink } from "../mediaLink";
import { SettingsDb } from "../server/db/SettingsDb";
import { spotifyAppTrack } from "../server/players/spotifyApp";
import { onAddItemsToQueue } from "./Playlist.telefunc";

type AddLinkResult = { name: string; itemId: string } | { error: string };

/**
 * Add a pasted YouTube video or Spotify track link to the end of a queue.
 * guestToken: from the guest page, so that guest can remove it later.
 */
export async function onAddLinkToQueue(
  queueId: string | undefined,
  text: string,
  guestToken?: string
): Promise<AddLinkResult> {
  const link = parseMediaLink(String(text ?? ""));
  if (!link) return { error: "Not a YouTube or Spotify track link" };

  try {
    let meta: { name: string; artists: string[] };
    if (link.player === "youtube") {
      const video = await SettingsDb.source.getVideoTitle(link.id);
      if (!video) return { error: "Video not found" };
      const videoError = linkVideoError(video.liveBroadcastContent);
      if (videoError) return { error: videoError };
      meta = { name: video.name, artists: [video.channel] };
    } else {
      const track = await spotifyAppTrack(link.id);
      if (!track) return { error: "Track not found" };
      meta = track;
    }
    const item = linkQueueItem(link, meta, Date.now());
    if (typeof guestToken === "string" && guestToken) item.addedBy = guestToken;
    const added = await onAddItemsToQueue(queueId, [item]);
    // Interstitials may be woven in around it; the track is the one added.
    const { id: itemId } = added.find(({ type }) => type === "track");
    return { name: meta.name, itemId };
  } catch (error) {
    console.error(`Adding ${text} failed:`, error);
    return { error: "Couldn't add that link, try again" };
  }
}

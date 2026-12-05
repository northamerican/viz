import { fillerVideoId } from "./consts";
import { VideosDb } from "./db/VideosDb";
import { youtube } from "./sources/youtube";

let pending: Promise<void> | null = null;

/** Download the filler through the normal pipeline if it isn't cached yet. */
export function ensureFiller() {
  pending ??= (async () => {
    await VideosDb.read();
    if (VideosDb.fillerVideo || VideosDb.getVideo(fillerVideoId)?.downloading)
      return;
    const url = `${youtube.baseUrl}${fillerVideoId}`;
    await VideosDb.addVideo({
      id: fillerVideoId,
      source: "youtube",
      sourceUrl: url,
      thumbnail: null,
      alternateVideos: null,
    });
    await youtube.downloadVideo({ videoId: fillerVideoId, url });
  })()
    .catch((e) => console.error("Filler download failed:", e))
    .finally(() => (pending = null));
  return pending;
}

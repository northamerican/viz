import type { QueueItem } from "Viz";
import { QueuesDb } from "./db/QueuesDb";
import { SettingsDb } from "./db/SettingsDb";
import { VideosDb } from "./db/VideosDb";

/**
 * Find the source video for a queue item and attach it (videos db + item).
 * On failure the error is stored on the item, so the downloader skips it.
 */
export async function getQueueItemVideo(queueItem: QueueItem) {
  const { track, id: queueItemId } = queueItem;
  const { artists, name, videoId: trackVideoId } = track;
  const artist = artists[0];

  try {
    const source = SettingsDb.source;
    let videoInfo;
    if (trackVideoId) {
      // Get video directly via id
      console.log(`Getting video ${trackVideoId}`);
      videoInfo = await source.getVideoInfo(trackVideoId);
    } else {
      // Get video id from name, artist
      console.log(`Getting video for ${name} - ${artist}`);
      const searchQuery = source.createSearchQuery({ artist, name });
      const videoSearchResults = await source.searchVideo(searchQuery);
      videoInfo =
        await source.getVideoInfoFromSearchResults(videoSearchResults);
    }
    const { videoId, url, thumbnail, alternateVideos } = videoInfo;

    await VideosDb.addVideo({
      id: videoId,
      source: SettingsDb.sourceId,
      sourceUrl: url,
      thumbnail,
      alternateVideos,
    });
    await QueuesDb.editItem(queueItemId, { videoId });

    return { videoId, url };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error(error);
    await QueuesDb.editItem(queueItemId, { error });
    return { videoId: null, url: null };
  }
}

let running: Promise<void> | null = null;
let rerun = false;

/**
 * Download undownloaded queue items one at a time, on the server.
 * Safe to call any time (items added, setting enabled, a manual download
 * finished): only one loop runs, and a call during a run makes it re-check
 * at the end. Previously this loop lived in the browser and held one HTTP
 * request open per download, so it died whenever a request dropped (long
 * encodes, tab closed, HMR) and nothing restarted it.
 */
export function downloadQueue() {
  if (running) {
    rerun = true;
    return running;
  }
  running = (async () => {
    do {
      rerun = false;
      let previousItemId: string | null = null;
      while (SettingsDb.settings.downloadQueueItems) {
        const queueItem = QueuesDb.nextDownloadableInQueue;
        if (!queueItem) break;
        // Same item back without being downloaded or erroring (e.g. download
        // cancelled): stop rather than retry it forever.
        if (queueItem.id === previousItemId) break;
        previousItemId = queueItem.id;

        const { videoId, url } = await getQueueItemVideo(queueItem);
        if (!videoId) continue;
        await SettingsDb.source.downloadVideo({ videoId, url });
      }
    } while (rerun);
  })()
    .catch((e) => console.error("Queue downloader failed:", e))
    .finally(() => (running = null));
  return running;
}

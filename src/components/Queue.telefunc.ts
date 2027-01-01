import type { QueueItem, QueuePlaylistReference, QueueStart } from "Viz";
import { SettingsDb } from "../server/db/SettingsDb";
import { QueuesDb } from "../server/db/QueuesDb";
import { PlayoutDb } from "../server/db/PlayoutDb";
import {
  getNewPlaylistItems,
  serialized,
  withInterstitials,
} from "../server/queueInterstitials";
import { activateQueue } from "../server/queueSwitch";
import { downloadQueue, getQueueItemVideo } from "../server/queueDownloader";

export async function onGetVideo(queueItem: QueueItem) {
  return getQueueItemVideo(queueItem);
}

/**
 * Start downloading one video (manual "Get Video"). Returns right away; the
 * download continues on the server and progress arrives via videos:write.
 */
export async function onDownloadVideo(videoId: string, url: string) {
  const { downloadVideo } = SettingsDb.source;
  downloadVideo({ videoId, url })
    .catch((e) => console.error(`Download of ${videoId} failed:`, e))
    // A manual download can block the queue loop (it skips a downloading
    // item), so resume it afterwards.
    .finally(() => downloadQueue());
}

/** Kick the server-side queue downloader. Returns right away. */
export async function onDownloadQueue() {
  downloadQueue();
}

export async function onRemoveQueueItem(queueItemId: string) {
  await QueuesDb.removeItem(queueItemId);
}

export async function onClearQueue(queueId: string) {
  await QueuesDb.clearQueue(queueId);
  await PlayoutDb.resetSession(queueId);
  return PlayoutDb.summary;
}

/** Make a queue the active one and start a new stream session (clients reload). */
export async function onActivateQueue(queueId: string, start: QueueStart) {
  return activateQueue(queueId, start);
}

export async function onUpdatePlaylistReference(
  queueId: string,
  playlistId: string,
  props: Pick<QueuePlaylistReference, "updatesQueue">
) {
  await QueuesDb.editPlaylist(queueId, playlistId, props);
}

export async function onRemovePlaylistReference(
  queueId: string,
  playlistId: string
) {
  await QueuesDb.removePlaylist(queueId, playlistId);
}

/**
 * Add new tracks from the queue's track playlists with "Updates Queue" on,
 * with interstitials woven in. Interstitials only arrive with new tracks here;
 * tracks added by hand get theirs in onAddItemsToQueue.
 */
export async function onUpdateQueueFromPlaylists(queueId: string) {
  await serialized(async () => {
    const queue = QueuesDb.getQueue(queueId);
    const newTrackItems = await getNewPlaylistItems(queue, "track");
    if (!newTrackItems.length) return;
    await QueuesDb.addItems(
      queueId,
      await withInterstitials(queue, newTrackItems)
    );
  });
}

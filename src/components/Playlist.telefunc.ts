import type { NewQueueItem, QueuePlaylistReference } from "Viz";
import { QueuesDb } from "../server/db/QueuesDb";
import { downloadQueue } from "../server/queueDownloader";
import { serialized, withInterstitials } from "../server/queueInterstitials";

/**
 * Add items by hand. Tracks get interstitials woven in, the same way as the
 * automatic playlist update, when the queue has an interstitial playlist with
 * "Updates Queue" on.
 */
export async function onAddItemsToQueue(
  queueId: string = QueuesDb.activeQueue.id,
  queueItems: NewQueueItem[]
) {
  const added = await serialized(async () => {
    const queue = QueuesDb.getQueue(queueId);
    return QueuesDb.addItems(
      queueId,
      await withInterstitials(queue, queueItems)
    );
  });
  // Start downloading on the server, so songs added from the guest page
  // download even when the host page (which also kicks this) isn't open.
  // Does nothing if "download queue items" is off or a run is going.
  downloadQueue();
  return added;
}

export async function onAddPlaylistToQueue(
  queueId: string = QueuesDb.activeQueue.id,
  queuePlaylistReference: QueuePlaylistReference
) {
  await QueuesDb.addPlaylist(queueId, queuePlaylistReference);
}

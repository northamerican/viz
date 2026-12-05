import type { NewQueueItem, QueuePlaylistReference } from "Viz";
import { QueuesDb } from "../server/db/QueuesDb";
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
  await serialized(async () => {
    const queue = QueuesDb.getQueue(queueId);
    await QueuesDb.addItems(
      queueId,
      await withInterstitials(queue, queueItems)
    );
  });
}

export async function onAddPlaylistToQueue(
  queueId: string = QueuesDb.activeQueue.id,
  queuePlaylistReference: QueuePlaylistReference
) {
  await QueuesDb.addPlaylist(queueId, queuePlaylistReference);
}

import { QueuesDb } from "../server/db/QueuesDb";
import { PlayoutDb } from "../server/db/PlayoutDb";
import { guestRemovalError } from "../server/guestRemoval";

/** A guest plays or pauses the TV: the host page, which drives it, obeys. */
export async function onGuestPlayPause(play: boolean) {
  vizEventEmitter.emit(play === true ? "control:play" : "control:pause");
}

/**
 * A guest removes a song they added, if it hasn't started yet. The token
 * proves it's theirs: pages never receive other guests' tokens.
 */
export async function onRemoveGuestQueueItem(
  queueItemId: string,
  guestToken: string
): Promise<{ error: string } | null> {
  await PlayoutDb.read();
  const queue = QueuesDb.queues.find(({ items }) =>
    items.some(({ id }) => id === queueItemId)
  );
  const error = guestRemovalError(
    queue,
    String(queueItemId),
    typeof guestToken === "string" ? guestToken : undefined,
    PlayoutDb.session
  );
  if (error) return { error };
  await QueuesDb.removeItem(queueItemId);
  return null;
}

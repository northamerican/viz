import { QueuesDb } from "../server/db/QueuesDb";
import { PlayoutDb } from "../server/db/PlayoutDb";
import { guestRemovalError } from "../server/guestRemoval";
import { withPlayout } from "../server/playout";

/**
 * A guest removes a song they added, if it hasn't started yet. The token
 * proves it's theirs: pages never receive other guests' tokens.
 */
export async function onRemoveGuestQueueItem(
  queueItemId: string,
  guestToken: string
): Promise<{ error: string } | null> {
  const session = await withPlayout(async () => {
    await PlayoutDb.read();
    return PlayoutDb.session;
  });
  const queue = QueuesDb.queues.find(({ items }) =>
    items.some(({ id }) => id === queueItemId)
  );
  const error = guestRemovalError(
    queue,
    String(queueItemId),
    typeof guestToken === "string" ? guestToken : undefined,
    session
  );
  if (error) return { error };
  await QueuesDb.removeItem(queueItemId);
  return null;
}

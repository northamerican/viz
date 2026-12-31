import type { PlayoutSession, Queue } from "Viz";

/**
 * Why a guest can't remove this queue item, or null if they can: it must be
 * one they added (same guest token) and must not have started streaming yet
 * (published segments are permanent). Items at or before the playout cursor
 * count as started even without entries: they aired in an earlier stream.
 */
export function guestRemovalError(
  queue: Queue | undefined,
  queueItemId: string,
  guestToken: string | undefined,
  session: PlayoutSession
): string | null {
  const index = queue?.items.findIndex(({ id }) => id === queueItemId) ?? -1;
  const item = queue?.items[index];
  if (!item || item.removed) return "That song isn't in the queue any more";
  if (!guestToken || item.addedBy !== guestToken)
    return "Only the person who added a song can remove it";

  const published = session.entries.some(
    ({ type, queueItemId: id }) => type === "video" && id === queueItemId
  );
  const cursorIndex =
    session.queueId === queue.id
      ? queue.items.findIndex(({ id }) => id === session.cursorQueueItemId)
      : -1;
  if (published || (cursorIndex !== -1 && index <= cursorIndex))
    return "That song has already started";
  return null;
}

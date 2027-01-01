import type { PlayoutSession, QueueItem, Video } from "Viz";

export type Slot = { item: QueueItem; video: Video | null };

/**
 * How many of the slot's video segments are already behind the stream's write
 * head: those published in this session, plus the ones a mid-song start
 * skipped. The next segment to publish is at this index.
 */
export const listedSegments = (
  session: PlayoutSession,
  { item, video }: Slot
) => {
  const published = session.entries
    .filter(
      (entry) =>
        entry.type === "video" &&
        entry.queueItemId === item.id &&
        entry.videoId === video?.id
    )
    .reduce((count, entry) => count + entry.durations.length, 0);
  const { startAt } = session;
  const skipped =
    startAt?.queueItemId === item.id && startAt.videoId === video?.id
      ? startAt.segment
      : 0;
  return published + skipped;
};

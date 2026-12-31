import type { PlayoutRange, QueueItemWithVideo } from "Viz";

/**
 * How far into an item the playhead is. An item can air as several video
 * ranges (filler spliced in while it encodes), so time is counted across its
 * own ranges only. Duration is the video's, or what's released if longer
 * (still encoding).
 */
export function itemProgress(
  ranges: PlayoutRange[],
  queueItemId: string,
  time: number,
  videoDuration: number
) {
  let elapsed = 0;
  let released = 0;
  for (const { type, queueItemId: id, start, end } of ranges) {
    if (type !== "video" || id !== queueItemId) continue;
    released += end - start;
    if (time >= end) elapsed += end - start;
    else if (time > start) elapsed += time - start;
  }
  return { elapsed, duration: Math.max(videoDuration, released) };
}

/** Songs that will air (interstitials air too, but aren't songs). */
const airs = ({ type, removed, error, video }: QueueItemWithVideo) =>
  type === "track" && !removed && !error && !video?.error;

/**
 * Songs coming up: after the current item, or in standby after the last item
 * that aired; everything if nothing has aired yet. Items removed from the
 * queue are skipped when looking for the last one that aired.
 */
export function upNext(
  items: QueueItemWithVideo[],
  ranges: PlayoutRange[],
  currentItemId: string | null,
  time: number | null
) {
  const index = (id: string | null) =>
    items.findIndex((item) => item.id === id);
  let after = index(currentItemId);
  if (after === -1 && time !== null) {
    for (let i = ranges.length - 1; i >= 0 && after === -1; i--) {
      const { type, start, queueItemId } = ranges[i];
      if (type === "video" && start <= time) after = index(queueItemId);
    }
  }
  return items.slice(after + 1).filter(airs);
}

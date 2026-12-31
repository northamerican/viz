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

/** Same rule as the playout: these never air. */
const airs = ({ type, removed, error, video }: QueueItemWithVideo) =>
  type === "track" && !removed && !error && !video?.error;

/**
 * Songs coming up: after the current item, or in standby after the last item
 * that aired; everything if nothing has aired yet.
 */
export function upNext(
  items: QueueItemWithVideo[],
  ranges: PlayoutRange[],
  currentItemId: string | null,
  time: number | null
) {
  const lastAiredId =
    currentItemId ??
    (time === null
      ? null
      : ranges.findLast(({ type, start }) => type === "video" && start <= time)
          ?.queueItemId);
  const after = items.findIndex(({ id }) => id === lastAiredId);
  return items.slice(after + 1).filter(airs);
}

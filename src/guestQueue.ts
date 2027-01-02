import type { PlayoutRange, QueueItemWithVideo } from "Viz";
import { isAirable } from "./queuePoint";

/**
 * How far into an item the playhead is. An item can air as several video
 * ranges (filler spliced in while it encodes), so time is counted across its
 * own ranges only. Duration is the video's, or what's released if longer
 * (still encoding). A song resumed mid-way starts at its first range's
 * videoOffset.
 */
export function itemProgress(
  ranges: PlayoutRange[],
  queueItemId: string,
  time: number,
  videoDuration: number
) {
  let firstOffset: number | undefined;
  let elapsed = 0;
  let released = 0;
  for (const { type, queueItemId: id, start, end, videoOffset } of ranges) {
    if (type !== "video" || id !== queueItemId) continue;
    firstOffset ??= videoOffset;
    released += end - start;
    if (time >= end) elapsed += end - start;
    else if (time > start) elapsed += time - start;
  }
  const offset = firstOffset ?? 0;
  return {
    elapsed: offset + elapsed,
    duration: Math.max(videoDuration, offset + released),
  };
}

/** Songs that will air (interstitials air too, but aren't songs). */
const airs = ({ type, removed, error, video }: QueueItemWithVideo) =>
  type === "track" && !removed && !error && !video?.error;

/**
 * Where "now" sits in the queue: everything before the index has had its
 * turn, everything from it on is current or coming up. That's the current
 * item, or in standby the item after the last one that aired (0 if nothing
 * has). Items removed from the queue are skipped when looking for the last
 * one that aired.
 */
function nowIndex(
  items: QueueItemWithVideo[],
  ranges: PlayoutRange[],
  currentItemId: string | null,
  time: number | null
) {
  const index = (id: string | null) =>
    items.findIndex((item) => item.id === id);
  const current = index(currentItemId);
  if (current !== -1) return current;
  if (time !== null) {
    for (let i = ranges.length - 1; i >= 0; i--) {
      const { type, start, queueItemId } = ranges[i];
      if (type !== "video" || start > time) continue;
      const aired = index(queueItemId);
      if (aired !== -1) return aired + 1;
    }
  }
  return 0;
}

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
  const from = nowIndex(items, ranges, currentItemId, time);
  const start = items[from]?.id === currentItemId ? from + 1 : from;
  return items.slice(start).filter(airs);
}

/**
 * Songs that have had their turn, oldest first: every song before the current
 * item (or the standby point) in the queue, like the host's seek bar, so
 * songs from earlier streams count too. A song counts if it can play, or if it
 * aired in this stream (removed after airing). Songs that can't play (errors,
 * not downloaded) are left out.
 */
export function played(
  items: QueueItemWithVideo[],
  ranges: PlayoutRange[],
  currentItemId: string | null,
  time: number | null
) {
  if (time === null) return [];
  const started = new Set(
    ranges
      .filter(({ type, start }) => type === "video" && start <= time)
      .map(({ queueItemId }) => queueItemId)
  );
  return items
    .slice(0, nowIndex(items, ranges, currentItemId, time))
    .filter(
      (item) =>
        item.type === "track" && (isAirable(item) || started.has(item.id))
    );
}

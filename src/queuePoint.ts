import type { PlayoutRange, QueueItem, Video } from "Viz";

// Pure helpers shared by client and server: types only, no db imports.

/** A place in a queue: a song and the time into it. */
export type QueuePoint = { queueId: string; queueItemId: string; time: number };
export type ItemPoint = Omit<QueuePoint, "queueId">;

export type AirableItem = Pick<QueueItem, "id" | "removed" | "error"> & {
  video?: Pick<Video, "segmentDurations" | "error"> | null;
};

/** Seconds of the video encoded so far (0 when there is none). */
export function encodedDuration(video: AirableItem["video"]): number {
  return (video?.segmentDurations ?? []).reduce((total, d) => total + d, 0);
}

/** Whether the item can play: not removed or errored, with something encoded. */
export function isAirable(item: AirableItem): boolean {
  return (
    !item.removed &&
    !item.error &&
    !!item.video &&
    !item.video.error &&
    encodedDuration(item.video) > 0
  );
}

const isVideo = (range: PlayoutRange) =>
  range.type === "video" && range.queueItemId !== null;

/**
 * Stream time of a song point, or null when the stream doesn't list that
 * moment (before its first listed part, after its last, or the song isn't in
 * the stream).
 */
export function streamTimeOf(
  ranges: PlayoutRange[],
  point: ItemPoint
): number | null {
  for (const range of ranges) {
    if (!isVideo(range) || range.queueItemId !== point.queueItemId) continue;
    const length = range.end - range.start;
    if (
      point.time >= range.videoOffset &&
      point.time < range.videoOffset + length
    ) {
      return range.start + point.time - range.videoOffset;
    }
  }
  return null;
}

/**
 * The song point under `barTime` on the seek bar. Filler resolves to the next
 * listed song's start; past what the stream lists, the bar continues through
 * the queue's encoded video; past all of it, it clamps to the last encoded
 * point. Null when nothing in the queue can air.
 */
export function barPoint(
  ranges: PlayoutRange[],
  items: AirableItem[],
  barTime: number
): ItemPoint | null {
  const time = Math.max(0, barTime);
  const listedEnd = ranges.at(-1)?.end ?? 0;

  const index = ranges.findIndex(
    (range) => time >= range.start && time < range.end
  );
  if (index >= 0) {
    const range = ranges[index];
    if (isVideo(range)) {
      return {
        queueItemId: range.queueItemId!,
        time: range.videoOffset + time - range.start,
      };
    }
    const next = ranges.slice(index + 1).find(isVideo);
    if (next) {
      return { queueItemId: next.queueItemId!, time: next.videoOffset };
    }
  }

  // Walk from the write head: the rest of the last listed song, then each
  // later airable song's encoded video.
  let remaining = Math.max(0, time - listedEnd);
  const lastVideo = ranges.findLast(isVideo);
  const lastIndex = lastVideo
    ? items.findIndex(({ id }) => id === lastVideo.queueItemId)
    : -1;

  if (lastVideo && lastIndex >= 0) {
    const item = items[lastIndex];
    const listedTo = lastVideo.videoOffset + (lastVideo.end - lastVideo.start);
    const rest = isAirable(item)
      ? Math.max(0, encodedDuration(item.video) - listedTo)
      : 0;
    if (remaining < rest) {
      return { queueItemId: item.id, time: listedTo + remaining };
    }
    remaining -= rest;
  }

  for (const item of items.slice(lastIndex + 1)) {
    if (!isAirable(item)) continue;
    const duration = encodedDuration(item.video);
    if (remaining < duration) return { queueItemId: item.id, time: remaining };
    remaining -= duration;
  }

  const last = items.findLast(isAirable);
  return last
    ? { queueItemId: last.id, time: encodedDuration(last.video) }
    : null;
}

/**
 * Seek within the live stream when the point is listed and the player can
 * reach it; otherwise a new session there.
 */
export function planJump(
  point: QueuePoint,
  activeQueueId: string | null,
  ranges: PlayoutRange[],
  seekableEnd: number
): { kind: "seek"; time: number } | { kind: "session"; point: QueuePoint } {
  if (point.queueId === activeQueueId) {
    const time = streamTimeOf(ranges, point);
    if (time !== null && time <= seekableEnd) return { kind: "seek", time };
  }
  return { kind: "session", point };
}

/**
 * How to carry out a seek to stream `time`: directly when the player can reach
 * it (at or before its seekable end), otherwise a jump to the queue point under
 * that time on the bar, which starts a new session when it must. With nothing
 * airable to jump to, a plain seek (the player clamps it).
 */
export function streamSeekPlan(
  ranges: PlayoutRange[],
  items: AirableItem[],
  time: number,
  seekableEnd: number
): { kind: "seek"; time: number } | { kind: "jump"; point: ItemPoint } {
  if (time <= seekableEnd) return { kind: "seek", time };
  const point = barPoint(ranges, items, time);
  return point ? { kind: "jump", point } : { kind: "seek", time };
}

/**
 * Next and Previous from filler (Standby) `range`: Next is the first airable
 * song after the one the filler follows (none after trailing Standby; the next
 * listed song when it follows none); Previous restarts the last airable song
 * at or before it, else the first airable one.
 */
export function fillerTransportPoints(
  ranges: PlayoutRange[],
  items: AirableItem[],
  range: PlayoutRange,
  time: number
): { next: ItemPoint | null; previous: ItemPoint | null } {
  const afterId = range.afterQueueItemId;
  let next: ItemPoint | null;
  if (afterId !== null) {
    next = nextPoint(items, afterId);
  } else {
    const after = barPoint(ranges, items, time);
    next = after && { queueItemId: after.queueItemId, time: 0 };
  }
  const afterIndex =
    afterId === null ? -1 : items.findIndex(({ id }) => id === afterId);
  const before =
    items.slice(0, afterIndex + 1).findLast(isAirable) ?? items.find(isAirable);
  return {
    next,
    previous: before ? { queueItemId: before.id, time: 0 } : null,
  };
}

/** Start of the first airable song after `afterItemId` (null: from the top). */
export function nextPoint(
  items: AirableItem[],
  afterItemId: string | null
): ItemPoint | null {
  let from = 0;
  if (afterItemId !== null) {
    const index = items.findIndex(({ id }) => id === afterItemId);
    if (index < 0) return null;
    from = index + 1;
  }
  const next = items.slice(from).find(isAirable);
  return next ? { queueItemId: next.id, time: 0 } : null;
}

/**
 * Restart the current song when past 3 s into it; otherwise the previous
 * airable song's start (at the first song, its own start).
 */
export function previousPoint(
  items: AirableItem[],
  current: ItemPoint | null
): ItemPoint | null {
  if (!current) return null;
  const restart = { queueItemId: current.queueItemId, time: 0 };
  if (current.time > 3) return restart;
  const index = items.findIndex(({ id }) => id === current.queueItemId);
  const previous = items.slice(0, Math.max(index, 0)).findLast(isAirable);
  return previous ? { queueItemId: previous.id, time: 0 } : restart;
}

/**
 * Time of a song point on the preview playlist, which lists only airable
 * songs' encoded video back to back. Null when the song isn't airable.
 */
export function previewTime(
  items: AirableItem[],
  point: ItemPoint
): number | null {
  let before = 0;
  for (const item of items) {
    if (item.id === point.queueItemId) {
      return isAirable(item) ? before + point.time : null;
    }
    if (isAirable(item)) before += encodedDuration(item.video);
  }
  return null;
}

/**
 * The items to list: removed ones only while the stream still lists them (as
 * crossed-off rows), so they vanish once a new session starts.
 */
export function visibleItems<T extends Pick<QueueItem, "id" | "removed">>(
  items: T[],
  ranges: PlayoutRange[]
): T[] {
  const listed = new Set(ranges.map(({ queueItemId }) => queueItemId));
  return items.filter(({ id, removed }) => !removed || listed.has(id));
}

/**
 * Where to go when the playhead reaches a removed song (`items` include the
 * crossed-off ones): the start of the next listed video of a kept song, else
 * the start of the next airable song in the queue, else the next listed range
 * (Standby). Null when the range under `current.time + lookAheadSec` isn't a
 * removed song's video, or the stream lists nothing after it yet.
 */
export function removedSkipTarget(
  ranges: PlayoutRange[],
  items: AirableItem[],
  current: { range: PlayoutRange; time: number },
  lookAheadSec = 0.3
):
  { kind: "stream"; time: number } | { kind: "item"; point: ItemPoint } | null {
  const probe = current.time + lookAheadSec;
  const index = ranges.findIndex(
    ({ start, end }) => probe >= start && probe < end
  );
  const under = index >= 0 ? ranges[index] : current.range;
  if (!isVideo(under)) return null;
  const removedId = under.queueItemId!;
  if (!items.find(({ id }) => id === removedId)?.removed) return null;

  const isRemoved = (id: string | null) =>
    !!items.find((item) => item.id === id)?.removed;
  const from = index >= 0 ? index : ranges.indexOf(under);
  const next = ranges
    .slice(from + 1)
    .find((range) => isVideo(range) && !isRemoved(range.queueItemId));
  if (next) return { kind: "stream", time: next.start };

  const point = nextPoint(items, removedId);
  if (point) return { kind: "item", point };

  // Nothing else can air: move on into whatever the stream lists next
  // (Standby), so the removed song still doesn't play out.
  const after = ranges
    .slice(from + 1)
    .find((range) => !(isVideo(range) && isRemoved(range.queueItemId)));
  return after ? { kind: "stream", time: after.start } : null;
}

/** Queue time: airable songs' encoded time, back to back, from the queue's top. */
export function queueDuration(items: AirableItem[]): number {
  return items.reduce(
    (total, item) =>
      total + (isAirable(item) ? encodedDuration(item.video) : 0),
    0
  );
}

/** Queue time before an item (its start; null if it isn't in `items`). */
function queueTimeBefore(items: AirableItem[], queueItemId: string) {
  let before = 0;
  for (const item of items) {
    if (item.id === queueItemId) return before;
    if (isAirable(item)) before += encodedDuration(item.video);
  }
  return null;
}

/** The song and time into it at a queue time, clamped to the queue (null: nothing airs). */
export function pointAtQueueTime(
  items: AirableItem[],
  queueTime: number
): ItemPoint | null {
  let remaining = Math.max(0, queueTime);
  let last: ItemPoint | null = null;
  for (const item of items) {
    if (!isAirable(item)) continue;
    const duration = encodedDuration(item.video);
    if (remaining < duration) return { queueItemId: item.id, time: remaining };
    remaining -= duration;
    last = { queueItemId: item.id, time: duration };
  }
  return last;
}

/**
 * Queue time of a stream time, so the timeline shows where the TV is in the
 * queue whichever stream is airing. Standby holds at the end of the song
 * before it; a removed song (skipped) sits at the next song's start.
 */
export function queueTimeAt(
  ranges: PlayoutRange[],
  items: AirableItem[],
  streamTime: number
): number {
  const range =
    ranges.find(({ start, end }) => streamTime >= start && streamTime < end) ??
    ranges.findLast(({ start }) => start <= streamTime);
  if (!range) return 0;
  if (isVideo(range)) {
    const item = items.find(({ id }) => id === range.queueItemId);
    const before = queueTimeBefore(items, range.queueItemId!) ?? 0;
    if (!item || !isAirable(item)) return before;
    const into =
      range.videoOffset + Math.min(streamTime, range.end) - range.start;
    return before + Math.min(into, encodedDuration(item.video));
  }
  const after = range.afterQueueItemId;
  if (!after) return 0;
  const before = queueTimeBefore(items, after) ?? 0;
  const item = items.find(({ id }) => id === after);
  return item && isAirable(item)
    ? before + encodedDuration(item.video)
    : before;
}

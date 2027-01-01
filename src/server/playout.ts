import type { PlayoutEntry, PlayoutSession, QueueItem, Video } from "Viz";
import { QueuesDb } from "./db/QueuesDb";
import { VideosDb } from "./db/VideosDb";
import { PlayoutDb } from "./db/PlayoutDb";
import { summarize } from "./playoutSummary";
import { listedSegments } from "./playoutSegments";
import { getHostPlayhead } from "./hostPlayhead";
import { skipFillerTime, syncClockToHost } from "../playhead";
import {
  clockMaxCatchUpMs,
  fillerMidVideoKeepAliveMs,
  offAirAfterMs,
  releaseLookaheadSec,
} from "./consts";

type Slot = { item: QueueItem; video: Video | null };

const isSkippable = ({ item, video }: Slot) =>
  item.removed || !!item.error || !!video?.error;

/** First queue item after the cursor that can still air (ready or not). */
const nextCandidate = (session: PlayoutSession, slots: Slot[]) => {
  const cursorIndex = slots.findIndex(
    ({ item }) => item.id === session.cursorQueueItemId
  );
  return slots.slice(cursorIndex + 1).find((slot) => !isSkippable(slot));
};

const hasSegments = (slot: Slot | undefined) =>
  !!slot?.video?.segmentDurations.length;

const timelineEnd = (session: PlayoutSession) =>
  session.entries.reduce(
    (total, entry) => total + entry.durations.reduce((t, d) => t + d, 0),
    0
  );

/** Append the slot's next encoded segment. Returns its duration, or 0 if none yet. */
function appendVideoSegment(session: PlayoutSession, slot: Slot, now: number) {
  const listed = listedSegments(session, slot);
  const duration = slot.video.segmentDurations[listed];
  if (duration === undefined) return 0;

  const last = session.entries.at(-1);
  const continuesLast =
    last?.type === "video" &&
    last.queueItemId === slot.item.id &&
    last.videoId === slot.video.id;

  if (continuesLast) {
    last.durations.push(duration);
  } else {
    session.entries.push({
      type: "video",
      queueItemId: slot.item.id,
      videoId: slot.video.id,
      firstSegment: listed,
      durations: [duration],
      startedAt: now,
      videoOffset: slot.video.segmentDurations
        .slice(0, listed)
        .reduce((total, d) => total + d, 0),
    });
  }
  return duration;
}

/** Append filler covering `seconds` (at least one segment). Returns seconds appended. */
function appendFiller(session: PlayoutSession, seconds: number, now: number) {
  const filler = VideosDb.fillerVideo;
  if (!filler) return 0;
  const loop = filler.segmentDurations;

  let entry = session.entries.at(-1);
  if (
    entry?.type !== "filler" ||
    entry.videoId !== filler.id ||
    entry.loopLength !== loop.length
  ) {
    entry = {
      type: "filler",
      queueItemId: null,
      videoId: filler.id,
      firstSegment: 0,
      loopLength: loop.length,
      durations: [],
      startedAt: now,
    } satisfies PlayoutEntry;
    session.entries.push(entry);
  }

  let appended = 0;
  do {
    const index = (entry.firstSegment + entry.durations.length) % loop.length;
    entry.durations.push(loop[index]);
    appended += loop[index];
  } while (appended < seconds);
  return appended;
}

async function doPublish() {
  await Promise.all([QueuesDb.read(), VideosDb.read(), PlayoutDb.read()]);

  const queue = QueuesDb.activeQueue;
  if (!queue) return;

  const now = Date.now();
  let session = PlayoutDb.session;
  if (session.queueId !== queue.id) {
    session = await PlayoutDb.resetSession(queue.id);
  }

  const slots: Slot[] = queue.items.map((item) => ({
    item,
    video: (item.videoId && VideosDb.getVideo(item.videoId)) || null,
  }));
  const cursorSlot = () =>
    slots.find(({ item }) => item.id === session.cursorQueueItemId);

  // Off air: stay ended until a new video is ready, then start a new stream.
  if (session.offAir) {
    const cursor = cursorSlot();
    const cursorHasMore =
      cursor &&
      !isSkippable(cursor) &&
      cursor.video?.segmentDurations.length > listedSegments(session, cursor);
    if (!cursorHasMore && !hasSegments(nextCandidate(session, slots))) return;
    // The new stream starts after the last aired item; an item cut off
    // mid-video (rare) is replayed from its start.
    let restartCursor = session.cursorQueueItemId;
    if (cursorHasMore) {
      const index = slots.indexOf(cursor);
      restartCursor = index > 0 ? slots[index - 1].item.id : null;
    }
    session = await PlayoutDb.resetSession(queue.id, restartCursor);
  }

  // Advance the channel clock. Sessions from before the clock existed start
  // it at their end, so they keep growing instead of going static.
  if (session.clock === undefined || session.clockAt === undefined) {
    session.clock = Math.max(0, timelineEnd(session) - releaseLookaheadSec);
    session.clockAt = now;
  }
  const elapsedMs = Math.min(
    Math.max(0, now - session.clockAt),
    clockMaxCatchUpMs
  );
  const previousClock = session.clock;
  session.clock += elapsedMs / 1000;
  // The host skips filler once a video follows it; the clock does too, and
  // catches up to a playing host, so pages reading the clock stay on the TV.
  session.clock = syncClockToHost(session.clock, session.id, getHostPlayhead());
  session.clock = skipFillerTime(summarize(session).ranges, session.clock);
  session.clockAt = now;
  let changed = session.clock !== previousClock;

  /**
   * Next real segment in queue order: more of the current item, else the start
   * of the next ready one. midVideo: the current item is still encoding.
   */
  let midVideo = false;
  const appendNextVideoSegment = () => {
    const cursor = cursorSlot();
    // A cursor without entries in this session already aired in a previous one.
    const started =
      cursor &&
      session.entries.some(
        (entry) =>
          entry.type === "video" && entry.queueItemId === cursor.item.id
      );
    if (started && !isSkippable(cursor) && cursor.video) {
      const duration = appendVideoSegment(session, cursor, now);
      if (duration) return duration;
      if (!cursor.video.downloaded) {
        midVideo = listedSegments(session, cursor) > 0;
        return 0; // wait for more of the current item
      }
    }
    const next = nextCandidate(session, slots);
    if (!hasSegments(next)) return 0;
    session.cursorQueueItemId = next.item.id;
    return appendVideoSegment(session, next, now);
  };

  // Release segments up to the frontier. Filler only when nothing real is
  // ready by then, so a video that's ready in time never has filler before it.
  const frontier = session.clock + releaseLookaheadSec;
  let listedEnd = timelineEnd(session);
  while (listedEnd < frontier) {
    let appended = appendNextVideoSegment();
    if (!appended) {
      // Don't splice filler into a video that's still encoding unless the
      // playlist would otherwise stop growing for too long.
      const mayFill =
        !midVideo || now - session.lastAppendAt >= fillerMidVideoKeepAliveMs;
      if (!mayFill) break;
      appended = appendFiller(session, 0, now); // one segment
      if (!appended) break; // filler not available yet
    }
    listedEnd += appended;
    session.lastAppendAt = now;
    changed = true;
  }

  // Off air after a long continuous filler run.
  const last = session.entries.at(-1);
  if (last?.type === "filler" && now - last.startedAt >= offAirAfterMs) {
    session.offAir = true;
    changed = true;
  }

  if (changed) await PlayoutDb.write();
}

// On globalThis: telefunc handlers and the HTTP server load separate instances
// of this module, and both must run on the same chain.
globalThis.vizPlayoutChain ??= Promise.resolve();

/** Run `work` after everything already queued, and before anything queued later. */
export function withPlayout<T>(work: () => Promise<T>): Promise<T> {
  const run = globalThis.vizPlayoutChain.then(work);
  globalThis.vizPlayoutChain = run.then(
    () => {},
    (e) => console.error("Playout work failed:", e)
  );
  return run;
}

/** Advance the stream timeline. Serialized so concurrent playlist requests can't interleave. */
export function publish() {
  return withPlayout(doPublish);
}

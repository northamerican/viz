import type {
  PlayoutEntry,
  PlayoutSession,
  Queue,
  QueueItem,
  QueuePlayhead,
  QueueStart,
  SessionStart,
  Video,
} from "Viz";
import { skipFillerTime, resolveStreamTime } from "../playhead";
import type { ServedPlayhead } from "../playhead";
import { summarize } from "./playoutSummary";

// Pure helpers: types only, no db imports (those open the data files at import).

type ResumePoint = {
  cursorQueueItemId: string | null;
  startAt: SessionStart | null;
};

type GetVideo = (videoId: string) => Video | null | undefined;

const sum = (durations: number[]) => durations.reduce((t, d) => t + d, 0);

/** Index of the segment containing `time`, or null when `time` is past the end. */
export function segmentAt(durations: number[], time: number): number | null {
  let end = 0;
  for (let i = 0; i < durations.length; i++) {
    end += durations[i];
    if (time < end) return i;
  }
  return null;
}

/**
 * The song and time into it that the stream shows at `streamTime`. In filler
 * it is the end of the video before it; null before any video or past the end.
 */
export function playheadAt(
  session: PlayoutSession,
  streamTime: number
): QueuePlayhead | null {
  let start = 0;
  let lastVideo: PlayoutEntry | null = null;
  for (const entry of session.entries) {
    const end = start + sum(entry.durations);
    if (streamTime >= start && streamTime < end) {
      if (entry.type === "video") {
        return {
          queueItemId: entry.queueItemId!,
          videoId: entry.videoId,
          time: (entry.videoOffset ?? 0) + (streamTime - start),
        };
      }
      if (!lastVideo) return null;
      return {
        queueItemId: lastVideo.queueItemId!,
        videoId: lastVideo.videoId,
        // Where the video's last aired segment ends. Filler can be spliced in
        // mid-video (still encoding), so not the video's full length.
        time: (lastVideo.videoOffset ?? 0) + sum(lastVideo.durations),
      };
    }
    if (entry.type === "video") lastVideo = entry;
    start = end;
  }
  return null;
}

/**
 * Where a session for `items` should begin so the queue resumes at `playhead`:
 * the cursor (last item already "played") and, for a mid-song start, the
 * segment to begin at.
 */
export function resumePoint(
  items: QueueItem[],
  playhead: QueuePlayhead | null,
  getVideo: GetVideo
): ResumePoint {
  const top: ResumePoint = { cursorQueueItemId: null, startAt: null };
  if (!playhead) return top;
  const index = items.findIndex((item) => item.id === playhead.queueItemId);
  if (index < 0) return top;

  const item = items[index];
  const prev = items[index - 1]?.id ?? null;
  const video = getVideo(item.videoId);

  // Gone or broken: point at it so playout skips to the next airable song
  // (at the end of the queue, that is standby).
  if (item.removed || item.error || video?.error) {
    return { cursorQueueItemId: item.id, startAt: null };
  }

  const fromZero: ResumePoint = { cursorQueueItemId: prev, startAt: null };
  if (!video || item.videoId !== playhead.videoId) return fromZero;

  const segment = segmentAt(video.segmentDurations, playhead.time);
  if (segment === null) {
    // Past the end: done if fully downloaded; otherwise the video may simply
    // not have that far yet, so start it over.
    return video.downloaded
      ? { cursorQueueItemId: item.id, startAt: null }
      : fromZero;
  }
  if (segment === 0) return fromZero;
  return {
    cursorQueueItemId: prev,
    startAt: { queueItemId: item.id, videoId: item.videoId, segment },
  };
}

/**
 * Stream time of what's on the TV now: the host's report if it's current,
 * else the channel clock, as the host page would play it (filler skipped).
 * Null when neither is known.
 */
export function tvStreamTime(
  session: PlayoutSession,
  host: ServedPlayhead | null,
  now: number
): number | null {
  const clock =
    session.clock !== undefined && session.clockAt !== undefined
      ? {
          sessionId: session.id,
          time: session.clock,
          ageMs: now - session.clockAt,
          receivedAt: now,
        }
      : null;
  const time = resolveStreamTime(
    session.id,
    host && { ...host, receivedAt: now },
    clock,
    now
  );
  if (time === null) return null;
  const { ranges } = summarize(session);
  const skipped = skipFillerTime(ranges, time);
  // Off the air after trailing filler the clock runs past the timeline; stay
  // just inside the last range so the playhead is where the last song aired.
  const last = ranges.at(-1);
  return last ? Math.min(skipped, last.end - 0.001) : skipped;
}

/** Where a session for `queue` begins, given where it should start from. */
export function sessionStart(
  queue: Queue,
  start: QueueStart,
  getVideo: GetVideo
): ResumePoint {
  if (start.from === "playhead")
    return resumePoint(queue.items, queue.playhead ?? null, getVideo);
  if (start.from === "top") return { cursorQueueItemId: null, startAt: null };
  const index = queue.items.findIndex((item) => item.id === start.queueItemId);
  if (index < 0) throw new Error("That song is no longer in the queue");
  if (start.time) {
    return resumePoint(
      queue.items,
      {
        queueItemId: start.queueItemId,
        videoId: queue.items[index].videoId,
        time: start.time,
      },
      getVideo
    );
  }
  return {
    cursorQueueItemId: queue.items[index - 1]?.id ?? null,
    startAt: null,
  };
}

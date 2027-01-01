import type {
  PlayoutEntry,
  PlayoutSession,
  QueueItem,
  QueuePlayhead,
  SessionStart,
  Video,
} from "Viz";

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

/** Where a video entry ends within its video (seconds). */
function videoEntryEnd(entry: PlayoutEntry, getVideo: GetVideo): number {
  const video = getVideo(entry.videoId);
  return video
    ? sum(video.segmentDurations)
    : (entry.videoOffset ?? 0) + sum(entry.durations);
}

/**
 * The song and time into it that the stream shows at `streamTime`. In filler
 * it is the end of the video before it; null before any video or past the end.
 */
export function playheadAt(
  session: PlayoutSession,
  streamTime: number,
  getVideo: GetVideo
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
        time: videoEntryEnd(lastVideo, getVideo),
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

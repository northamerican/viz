import type { PlayoutRange, PlayoutSession, PlayoutSummary } from "Viz";

export function summarize(session: PlayoutSession): PlayoutSummary {
  let time = 0;
  let lastVideoQueueItemId: string | null = null;
  const ranges = session.entries.map((entry): PlayoutRange => {
    const start = time;
    time += entry.durations.reduce((total, d) => total + d, 0);
    const range: PlayoutRange = {
      type: entry.type,
      queueItemId: entry.queueItemId,
      afterQueueItemId: entry.type === "filler" ? lastVideoQueueItemId : null,
      start,
      end: time,
      videoOffset: entry.type === "video" ? (entry.videoOffset ?? 0) : 0,
    };
    if (entry.type === "video") lastVideoQueueItemId = entry.queueItemId;
    return range;
  });

  return { sessionId: session.id, offAir: session.offAir, ranges };
}

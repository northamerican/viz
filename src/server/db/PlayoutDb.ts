import type { PlayoutSession, PlayoutSummary, PlayoutRange } from "Viz";
import { v4 as uuidv4 } from "uuid";
import { playoutDbName } from "../consts";
import { VizEventPreset } from "./adapters/VizEventAdapter";

type PlayoutDbType = {
  session: PlayoutSession;
};

const newSession = (
  queueId: string | null,
  cursorQueueItemId: string | null = null
): PlayoutSession => ({
  id: uuidv4(),
  queueId,
  startTime: Date.now(),
  entries: [],
  cursorQueueItemId,
  lastAppendAt: Date.now(),
  clock: 0,
  clockAt: Date.now(),
  offAir: false,
});

const playoutDb = await VizEventPreset<PlayoutDbType>(playoutDbName, {
  session: newSession(null),
});

// Note: the HTTP server and telefunc handlers load separate instances of this
// module, so every operation reads from disk before modifying and writing.
export const PlayoutDb = {
  async read() {
    await playoutDb.read();
  },

  async write() {
    await playoutDb.write();
  },

  get session(): PlayoutSession {
    return playoutDb.data.session;
  },

  /** Start a fresh stream. cursorQueueItemId: last item already aired (off-air restart). */
  async resetSession(
    queueId: string | null,
    cursorQueueItemId: string | null = null
  ) {
    await playoutDb.read();
    playoutDb.data.session = newSession(queueId, cursorQueueItemId);
    await playoutDb.write();
    return playoutDb.data.session;
  },

  get summary(): PlayoutSummary {
    return summarize(this.session);
  },
};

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
      // TODO(task 2): carry entry.videoOffset.
      videoOffset: 0,
    };
    if (entry.type === "video") lastVideoQueueItemId = entry.queueItemId;
    return range;
  });

  return { sessionId: session.id, offAir: session.offAir, ranges };
}

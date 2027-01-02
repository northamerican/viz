import type { PlayoutSession, PlayoutSummary, SessionStart } from "Viz";
import { v4 as uuidv4 } from "uuid";
import { playoutDbName } from "../consts";
import { VizEventPreset } from "./adapters/VizEventAdapter";
import { summarize } from "../playoutSummary";

export { summarize };

type PlayoutDbType = {
  session: PlayoutSession;
};

const newSession = (
  queueId: string | null,
  cursorQueueItemId: string | null = null,
  startAt: SessionStart | null = null
): PlayoutSession => ({
  id: uuidv4(),
  queueId,
  startTime: Date.now(),
  entries: [],
  cursorQueueItemId,
  lastAppendAt: Date.now(),
  clock: 0,
  clockAt: Date.now(),
  startAt,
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

  /**
   * Start a fresh stream. cursorQueueItemId: last item already aired (off-air
   * restart). startAt: begin the first song partway in.
   */
  async resetSession(
    queueId: string | null,
    cursorQueueItemId: string | null = null,
    startAt: SessionStart | null = null
  ) {
    await playoutDb.read();
    // Return our own copy: a concurrent read() can swap playoutDb.data back
    // to the on-disk (old) session while write() is pending.
    const session = newSession(queueId, cursorQueueItemId, startAt);
    playoutDb.data.session = session;
    await playoutDb.write();
    return session;
  },

  get summary(): PlayoutSummary {
    return summarize(this.session);
  },
};

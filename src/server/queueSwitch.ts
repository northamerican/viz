import type { PlayoutSummary, QueueStart } from "Viz";
import { QueuesDb } from "./db/QueuesDb";
import { VideosDb } from "./db/VideosDb";
import { PlayoutDb, summarize } from "./db/PlayoutDb";
import { withPlayout } from "./playout";
import { getHostPlayhead } from "./hostPlayhead";
import { playheadAt, sessionStart, tvStreamTime } from "./queuePlayhead";

/**
 * Make `queueId` the active queue and start a new stream session for it at
 * `start`. The outgoing queue's playhead is saved from what's on the TV now.
 * Serialized with publishing so a tick can't overwrite the new session.
 */
export function activateQueue(
  queueId: string,
  start: QueueStart
): Promise<PlayoutSummary> {
  return withPlayout(async () => {
    // Separate module instances (telefunc vs HTTP server): read from disk first.
    await Promise.all([QueuesDb.read(), VideosDb.read(), PlayoutDb.read()]);
    const queue = QueuesDb.requireQueue(queueId);
    const getVideo = (id: string) => VideosDb.getVideo(id);

    const session = PlayoutDb.session;
    if (
      session.queueId &&
      session.queueId !== queueId &&
      QueuesDb.getQueue(session.queueId)
    ) {
      const time = tvStreamTime(session, getHostPlayhead(), Date.now());
      const playhead = time === null ? null : playheadAt(session, time);
      if (playhead) await QueuesDb.setPlayhead(session.queueId, playhead);
    }

    const { cursorQueueItemId, startAt } = sessionStart(queue, start, getVideo);
    await QueuesDb.playQueue(queueId);
    await QueuesDb.setPlayhead(queueId, null);
    const fresh = await PlayoutDb.resetSession(
      queueId,
      cursorQueueItemId,
      startAt
    );
    return summarize(fresh);
  });
}

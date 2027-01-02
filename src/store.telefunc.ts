import type { PlayoutWithClock } from "Viz";
import { AccountsDb } from "./server/db/AccountsDb";
import { QueuesDb } from "./server/db/QueuesDb";
import { VideosDb } from "./server/db/VideosDb";
import { SettingsDb } from "./server/db/SettingsDb";
import { PlayoutDb, summarize } from "./server/db/PlayoutDb";
import { ensureFiller } from "./server/filler";
import { withPlayout } from "./server/playout";
import { appUrl } from "./server/consts";

export async function onGetAppUrl() {
  return appUrl;
}

export async function onGetSettings() {
  return SettingsDb.settings;
}

export async function onGetQueuesWithVideos() {
  // Separate module instances (telefunc vs HTTP server): read from disk first.
  // PlayoutDb reads wait in the playout queue so they can't clobber a write.
  const [{ queueId: playingQueueId, entries }] = await Promise.all([
    withPlayout(async () => {
      await PlayoutDb.read();
      return PlayoutDb.session;
    }),
    QueuesDb.read(),
    VideosDb.read(),
  ]);
  const streamed = new Set(
    entries
      .filter(({ type }) => type === "video")
      .map(({ queueItemId }) => queueItemId)
  );
  // Guest tokens let their owner remove songs, so they stay on the server.
  return QueuesDb.queuesWithVideos.map((queue) => {
    // Songs removed after they went into the stream stay listed (crossed
    // off) until a new session starts; everything else drops them.
    const items =
      queue.id === playingQueueId
        ? QueuesDb.getQueue(queue.id)
            .items.filter(({ id, removed }) => !removed || streamed.has(id))
            .map(QueuesDb.getItemWithVideo)
        : queue.items;
    return {
      ...queue,
      items: items.map((item) => {
        const shared = { ...item };
        delete shared.addedBy;
        return shared;
      }),
    };
  });
}

export async function onGetAccountsAsArray() {
  return AccountsDb.accountsAsArray;
}

export async function onGetPlayout(): Promise<PlayoutWithClock> {
  // Waits in the playout queue so it can't clobber a write in progress.
  const session = await withPlayout(async () => {
    await PlayoutDb.read();
    return PlayoutDb.session;
  });
  const { id, clock, clockAt } = session;
  return {
    ...summarize(session),
    // Fallback "now" for pages that don't get a host playhead.
    clock:
      clock === undefined || clockAt === undefined
        ? null
        : { sessionId: id, time: clock, ageMs: Date.now() - clockAt },
  };
}

/** Runs in the same context as queue downloads, so videos db writes don't collide. */
export async function onEnsureFiller() {
  ensureFiller();
}

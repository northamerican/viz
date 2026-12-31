import type { PlayoutWithClock } from "Viz";
import { AccountsDb } from "./server/db/AccountsDb";
import { QueuesDb } from "./server/db/QueuesDb";
import { SettingsDb } from "./server/db/SettingsDb";
import { PlayoutDb } from "./server/db/PlayoutDb";
import { ensureFiller } from "./server/filler";
import { appUrl } from "./server/consts";

export async function onGetAppUrl() {
  return appUrl;
}

export async function onGetSettings() {
  return SettingsDb.settings;
}

export async function onGetQueuesWithVideos() {
  // Guest tokens let their owner remove songs, so they stay on the server.
  return QueuesDb.queuesWithVideos.map((queue) => ({
    ...queue,
    items: queue.items.map((item) => {
      const shared = { ...item };
      delete shared.addedBy;
      return shared;
    }),
  }));
}

export async function onGetAccountsAsArray() {
  return AccountsDb.accountsAsArray;
}

export async function onGetPlayout(): Promise<PlayoutWithClock> {
  await PlayoutDb.read();
  const { id, clock, clockAt } = PlayoutDb.session;
  return {
    ...PlayoutDb.summary,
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

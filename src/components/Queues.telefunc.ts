import type { PlayoutSummary } from "Viz";
import { QueuesDb } from "../server/db/QueuesDb";
import { VideosDb } from "../server/db/VideosDb";
import { PlayoutDb } from "../server/db/PlayoutDb";
import { withPlayout } from "../server/playout";
import { downloadQueue } from "../server/queueDownloader";

// Separate module instances (telefunc vs HTTP server): read from disk first.
const readDbs = () => Promise.all([QueuesDb.read(), VideosDb.read()]);

export async function onCreateQueue(): Promise<string> {
  await readDbs();
  const { id } = await QueuesDb.createQueue();
  return id;
}

export async function onRenameQueue(queueId: string, name: string) {
  await readDbs();
  await QueuesDb.renameQueue(queueId, name);
}

export async function onDuplicateQueue(queueId: string): Promise<string> {
  await readDbs();
  const { id } = await QueuesDb.duplicateQueue(queueId);
  return id;
}

/**
 * Delete a queue. Deleting the only queue replaces it with a fresh active one,
 * which also resets the stream session; the new summary is returned then.
 */
export async function onDeleteQueue(
  queueId: string
): Promise<PlayoutSummary | null> {
  // Deleting an inactive queue doesn't touch the stream. The only queue is the
  // active one, so the queue change and the session reset go together inside
  // withPlayout: a publish tick can't run between them.
  const summary = await withPlayout(async () => {
    await Promise.all([readDbs(), PlayoutDb.read()]);
    const { replacedActive } = await QueuesDb.deleteQueue(queueId);
    if (!replacedActive) return null;
    await PlayoutDb.resetSession(QueuesDb.activeQueue.id);
    return PlayoutDb.summary;
  });
  // The replacement queue is active now; only the active queue downloads.
  if (summary) downloadQueue();
  return summary;
}

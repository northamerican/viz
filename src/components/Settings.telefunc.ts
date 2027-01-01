import { type Dirent, readdirSync, rmSync } from "fs";
import { readdir, stat } from "fs/promises";
import { VideosDb } from "../server/db/VideosDb";
import { hlsDir } from "../server/consts";
import { SettingsDb } from "../server/db/SettingsDb";
import { PlayoutDb } from "../server/db/PlayoutDb";
import { QueuesDb } from "../server/db/QueuesDb";
import { ensureFiller } from "../server/filler";
import { store } from "../store";

export async function onSaveSettings(settings: typeof store.settings) {
  SettingsDb.update({ settings });
}

// Total bytes of every file under the HLS directory.
export async function onGetVideosSize(): Promise<number> {
  const entries = await readdir(hlsDir, {
    recursive: true,
    withFileTypes: true,
  }).catch(() => [] as Dirent[]);
  const sizes = await Promise.all(
    entries
      .filter((entry) => entry.isFile())
      .map((entry) =>
        stat(`${entry.parentPath}/${entry.name}`).then(
          (s) => s.size,
          () => 0 // Removed between readdir and stat.
        )
      )
  );
  return sizes.reduce((total, size) => total + size, 0);
}

export async function onDeleteVideos() {
  await SettingsDb.update({
    settings: {
      ...SettingsDb.settings,
      downloadQueueItems: false,
    },
  });
  await VideosDb.killVideoProcesses(VideosDb.processingVideoIds);

  // Wait until writing to videos db has completed
  await new Promise<void>((resolve) => {
    const waitForKilledProcesses = setInterval(() => {
      const noProcesses = Object.values(VideosDb.videos).every(
        (video) => !video.pid
      );

      if (noProcesses) {
        clearInterval(waitForKilledProcesses);
        resolve();
      }
    }, 250);
  });

  // Delete videos db
  await VideosDb.deleteDb();

  // Delete video files
  readdirSync(hlsDir).forEach((f) =>
    rmSync(`${hlsDir}/${f}`, { recursive: true })
  );

  // Published segments are gone: start a new stream and rebuild the filler.
  await PlayoutDb.resetSession(QueuesDb.activeQueue?.id ?? null);
  ensureFiller();
}

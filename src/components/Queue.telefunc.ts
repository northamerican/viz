import type {
  QueueItem,
  QueuePlaylistReference,
  NewQueueItem,
  Queue,
} from "Viz";
import { SettingsDb } from "../server/db/SettingsDb";
import { QueuesDb } from "../server/db/QueuesDb";
import { PlayoutDb } from "../server/db/PlayoutDb";
import playerApi from "../server/players";
import { AccountsDb } from "../server/db/AccountsDb";
import type { PlayerId } from "../types/VizPlayer";
import { interstitalEveryTracksCount } from "../consts";
import { downloadQueue, getQueueItemVideo } from "../server/queueDownloader";

export async function onGetVideo(queueItem: QueueItem) {
  return getQueueItemVideo(queueItem);
}

/**
 * Start downloading one video (manual "Get Video"). Returns right away; the
 * download continues on the server and progress arrives via videos:write.
 */
export async function onDownloadVideo(videoId: string, url: string) {
  const { downloadVideo } = SettingsDb.source;
  downloadVideo({ videoId, url })
    .catch((e) => console.error(`Download of ${videoId} failed:`, e))
    // A manual download can block the queue loop (it skips a downloading
    // item), so resume it afterwards.
    .finally(() => downloadQueue());
}

/** Kick the server-side queue downloader. Returns right away. */
export async function onDownloadQueue() {
  downloadQueue();
}

export async function onRemoveQueueItem(queueItemId: string) {
  await QueuesDb.removeItem(queueItemId);
}

export async function onClearQueue(queueId: string) {
  await QueuesDb.clearQueue(queueId);
  await PlayoutDb.resetSession(queueId);
  return PlayoutDb.summary;
}

/** Restart the stream from the top of the queue (new session → clients reload). */
export async function onPlayQueue(queueId: string) {
  await QueuesDb.playQueue(queueId);
  await PlayoutDb.resetSession(queueId);
  return PlayoutDb.summary;
}

export async function onUpdatePlaylistReference(
  queueId: string,
  playlistId: string,
  props: Pick<QueuePlaylistReference, "updatesQueue">
) {
  await QueuesDb.editPlaylist(queueId, playlistId, props);
}

export async function onRemovePlaylistReference(
  queueId: string,
  playlistId: string
) {
  await QueuesDb.removePlaylist(queueId, playlistId);
}

async function getNewTracks(
  queue: Queue,
  playlistReference: QueuePlaylistReference
) {
  const playlistAccountLoggedIn = AccountsDb.account(
    playlistReference.account.id
  )?.isLoggedIn;

  if (!playlistAccountLoggedIn) return [];

  // Get playlist contents
  const { id, account } = playlistReference;
  const player = new playerApi[<PlayerId>account.player](account.id);
  const playlist = await player.getPlaylist(id);

  if (!playlist) return [];

  // Only get tracks that are newly added to the playlist
  const queueItems = queue.items.filter(
    (item) => !item.removed && item.playlistId === playlistReference.id
  );
  const latestAddedAt = Math.max(
    ...queueItems.map((item) => item.track.addedAt)
  );
  // TODO handle generated playlists where all tracks have  addedAt: 0.
  const existingTrackIds = queue.items.map((item) => item.track.id);
  const newTracks = playlist.tracks.filter(
    (track) =>
      // Track added after the latest added track
      track.addedAt >= latestAddedAt &&
      // Is not already in the list
      !existingTrackIds.includes(track.id)
  );

  return newTracks;
}

export async function onUpdateQueueFromPlaylists(queueId: string) {
  // Tracks
  const queue = QueuesDb.getQueue(queueId);
  const { playlists } = queue;

  const trackPlaylists = playlists.filter(
    (playlist) => playlist.type === "track" && playlist.updatesQueue
  );
  const newTracks = await Promise.all(
    trackPlaylists.map((playlist) => getNewTracks(queue, playlist))
  );

  const newTrackQueueItems = newTracks
    .flatMap((playlist, playlistIndex) =>
      playlist.map(
        (track) =>
          ({
            track,
            videoId: null,
            removed: false,
            playlistId: trackPlaylists[playlistIndex].id,
            accountId: trackPlaylists[playlistIndex].account.id,
            type: "track",
          }) as NewQueueItem
      )
    )
    .sort((item1, item2) => item1.track.addedAt - item2.track.addedAt);

  if (!newTrackQueueItems.length) return;

  // Interstitials
  const interstitialsPlaylists = playlists.filter(
    (playlist) => playlist.type === "interstitial" && playlist.updatesQueue
  );

  if (!interstitialsPlaylists.length)
    return QueuesDb.addItems(queueId, newTrackQueueItems);

  const newInterstitials = await Promise.all(
    interstitialsPlaylists.map((playlist) => getNewTracks(queue, playlist))
  );

  const newInterstitialQueueItems = newInterstitials
    .flatMap((playlist, playlistIndex) =>
      playlist.map(
        (track) =>
          ({
            track,
            videoId: null,
            removed: false,
            playlistId: interstitialsPlaylists[playlistIndex].id,
            accountId: interstitialsPlaylists[playlistIndex].account.id,
            type: "interstitial",
          }) as NewQueueItem
      )
    )
    .sort((item1, item2) => item1.track.addedAt - item2.track.addedAt);

  if (!newInterstitialQueueItems.length)
    return QueuesDb.addItems(queueId, newTrackQueueItems);

  // Insert interstitials between new tracks
  const lastInterstitialCount =
    queue.items.length -
    1 -
    queue.items.findLastIndex((item) => item.type === "interstitial");

  const shouldPrependInterstitial =
    lastInterstitialCount >= interstitalEveryTracksCount;

  const newQueueItems = [];
  // Insert interstitial at the beginning if the queue is due for one
  if (shouldPrependInterstitial) {
    newQueueItems.push(newInterstitialQueueItems.shift());
  }

  newQueueItems.push(
    ...newTrackQueueItems.flatMap((newTrackQueueItem, i) => {
      const hasAvailableInterstitial = newInterstitialQueueItems.length;
      const shouldInsertInterstitial =
        (i + 1) % interstitalEveryTracksCount === 0;

      return hasAvailableInterstitial && shouldInsertInterstitial
        ? [newTrackQueueItem, newInterstitialQueueItems.shift()]
        : newTrackQueueItem;
    })
  );

  await QueuesDb.addItems(queueId, newQueueItems);
}

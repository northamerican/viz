import type {
  ItemType,
  NewQueueItem,
  Queue,
  QueueItem,
  QueuePlaylistReference,
  Track,
} from "Viz";
import type { PlayerId } from "../types/VizPlayer";
import playerApi from "./players";
import { AccountsDb } from "./db/AccountsDb";
import { interstitalEveryTracksCount } from "../consts";

// Shared by the manual "Add to Queue" and the automatic playlist update, so
// both space interstitials the same way. Lives outside the .telefunc files
// because everything those export becomes callable from the browser.

let lock = Promise.resolve();

/**
 * Run queue additions one at a time, so a manual add and the periodic
 * playlist update can't both pick the same new interstitial (or track).
 */
export function serialized<T>(work: () => Promise<T>): Promise<T> {
  const run = lock.then(work);
  lock = run.then(
    () => {},
    () => {}
  );
  return run;
}

/**
 * Playlist tracks added on or after the newest one the queue already has
 * from that playlist, and not in the queue yet. [] if the playlist's account
 * is signed out or the playlist can't be found.
 */
async function getNewTracks(
  queue: Queue,
  playlistReference: QueuePlaylistReference
): Promise<Track[]> {
  const playlistAccountLoggedIn = AccountsDb.account(
    playlistReference.account.id
  )?.isLoggedIn;

  if (!playlistAccountLoggedIn) return [];

  // Get playlist contents
  const { id, account } = playlistReference;
  const player = new playerApi[<PlayerId>account.player](account.id);
  let playlist;
  try {
    playlist = await player.getPlaylist(id);
  } catch (error) {
    // One playlist failing (e.g. YouTube quota exhausted) shouldn't stop the
    // queue's other playlists from updating; it's retried next interval.
    console.error(
      `Couldn't check ${account.player} playlist "${playlistReference.name}" for new tracks: ${error instanceof Error ? error.message : error}`
    );
    return [];
  }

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
  return playlist.tracks.filter(
    (track) =>
      // Track added after the latest added track
      track.addedAt >= latestAddedAt &&
      // Is not already in the list
      !existingTrackIds.includes(track.id)
  );
}

/**
 * New items from the queue's playlists of this type that have "Updates
 * Queue" on, oldest added first.
 */
export async function getNewPlaylistItems(
  queue: Queue,
  type: ItemType
): Promise<NewQueueItem[]> {
  const playlists = queue.playlists.filter(
    (playlist) => playlist.type === type && playlist.updatesQueue
  );
  const tracksByPlaylist = await Promise.all(
    playlists.map((playlist) => getNewTracks(queue, playlist))
  );
  return tracksByPlaylist
    .flatMap((tracks, playlistIndex) =>
      tracks.map((track): NewQueueItem => ({
        track,
        videoId: null,
        removed: false,
        playlistId: playlists[playlistIndex].id,
        accountId: playlists[playlistIndex].account.id,
        type,
      }))
    )
    .sort((item1, item2) => item1.track.addedAt - item2.track.addedAt);
}

/** Tracks queued since the last interstitial (removed items don't air). */
export function tracksSinceLastInterstitial(
  items: Pick<QueueItem, "type" | "removed">[]
) {
  let count = 0;
  for (let i = items.length - 1; i >= 0; i--) {
    const { type, removed } = items[i];
    if (removed) continue;
    if (type === "interstitial") break;
    if (type === "track") count++;
  }
  return count;
}

/**
 * Put an interstitial after every `everyN` tracks, counting on from the
 * `sinceLast` tracks already queued. If the queue was already due for one
 * (none were available last time), it goes first. Interstitials in
 * `newItems` (added by hand) reset the count. Unused `interstitials` are left
 * out; they're still new next time.
 */
export function weaveInterstitials<Item extends Pick<QueueItem, "type">>(
  sinceLast: number,
  newItems: Item[],
  interstitials: Item[],
  everyN: number
): Item[] {
  const pool = [...interstitials];
  const woven: Item[] = [];
  let count = sinceLast;
  const insertIfDue = () => {
    if (count < everyN || !pool.length) return;
    woven.push(pool.shift());
    count = 0;
  };

  insertIfDue();
  for (const item of newItems) {
    woven.push(item);
    if (item.type === "interstitial") count = 0;
    else if (item.type === "track") count++;
    insertIfDue();
  }
  return woven;
}

/**
 * newItems with new interstitials (from interstitial playlists with "Updates
 * Queue" on) woven in. Never fails: if the interstitials can't be fetched,
 * newItems come back as they are.
 */
export async function withInterstitials(
  queue: Queue,
  newItems: NewQueueItem[]
): Promise<NewQueueItem[]> {
  if (!newItems.some(({ type }) => type === "track")) return newItems;

  let interstitials: NewQueueItem[] = [];
  try {
    interstitials = await getNewPlaylistItems(queue, "interstitial");
  } catch (e) {
    console.error("Couldn't fetch new interstitials:", e);
  }
  // Don't auto-add an interstitial that's being added by hand right now.
  const addingIds = new Set(newItems.map(({ track }) => track.id));
  interstitials = interstitials.filter(({ track }) => !addingIds.has(track.id));

  return weaveInterstitials(
    tracksSinceLastInterstitial(queue.items),
    newItems,
    interstitials,
    interstitalEveryTracksCount
  );
}

import type { PlaylistSummary } from "Viz";
import playerApi from "../server/players";
import { AccountsDb } from "../server/db/AccountsDb";
import { PlayerId } from "../types/VizPlayer";

export async function onLoadPlaylists(playerId: PlayerId, accountId: string) {
  const player = new playerApi[playerId](accountId);
  const page = await player.getPlaylists();

  let pinnedIds = AccountsDb.pinnedPlaylistIds(accountId);
  const pageIds = new Set(page.items.map(({ id }) => id));
  const offPageIds = pinnedIds.filter((id) => !pageIds.has(id));

  let extraItems: PlaylistSummary[] = [];
  if (offPageIds.length) {
    try {
      const { items, missingIds } =
        await player.getPlaylistSummaries(offPageIds);
      extraItems = items;
      if (missingIds.length) {
        pinnedIds = await AccountsDb.unpinPlaylists(accountId, missingIds);
      }
    } catch (error) {
      // Don't fail the whole list over pins; they'll be retried next load.
      console.error("Pinned playlists lookup failed", error);
    }
  }

  return {
    playlists: { items: [...extraItems, ...page.items], pinnedIds },
  };
}

export async function onPinPlaylist(accountId: string, playlistId: string) {
  const pinnedIds = await AccountsDb.pinPlaylist(accountId, playlistId);
  return { pinnedIds };
}

export async function onUnpinPlaylist(accountId: string, playlistId: string) {
  const pinnedIds = await AccountsDb.unpinPlaylists(accountId, [playlistId]);
  return { pinnedIds };
}

export async function onLoadPlaylist(
  playerId: PlayerId,
  accountId: string,
  playlistId: string
) {
  const player = new playerApi[playerId](accountId);
  const playlist = await player.getPlaylist(playlistId);
  return { playlist };
}

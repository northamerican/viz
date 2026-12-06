import { accountsDbName } from "../consts";
import type { Account, AccountDbItem } from "Viz";
import { VizEventPreset } from "./adapters/VizEventAdapter";

type AccountsDbType = {
  [accountId: string]: AccountDbItem;
};

const accountsDb = await VizEventPreset<AccountsDbType>(accountsDbName, {});

export const AccountsDb = {
  get accounts() {
    return accountsDb.data;
  },

  get accountsAsArray(): Account[] {
    return Object.values(this.accounts).map(
      ({ id, displayName, player, isLoggedIn, profileUrl }): Account => ({
        id,
        displayName,
        player,
        isLoggedIn,
        profileUrl,
        playlists: null,
      })
    );
  },

  account(accountId: string) {
    return accountsDb.data?.[accountId];
  },

  async add(accountId: string, props: AccountDbItem) {
    await accountsDb.update((data) => {
      // add() runs on every login and token refresh with a full record built
      // from a possibly stale copy; the stored pins always win.
      data[accountId] = {
        ...props,
        pinnedPlaylistIds: data[accountId]?.pinnedPlaylistIds ?? [],
      };
    });

    return this.accounts[accountId];
  },

  pinnedPlaylistIds(accountId: string): string[] {
    return this.account(accountId)?.pinnedPlaylistIds ?? [];
  },

  async pinPlaylist(accountId: string, playlistId: string) {
    await accountsDb.update((data) => {
      const account = data[accountId];
      if (!account) return;
      const ids = account.pinnedPlaylistIds ?? [];
      if (!ids.includes(playlistId)) {
        account.pinnedPlaylistIds = [...ids, playlistId];
      }
    });
    return this.pinnedPlaylistIds(accountId);
  },

  async unpinPlaylists(accountId: string, playlistIds: string[]) {
    await accountsDb.update((data) => {
      const account = data[accountId];
      if (!account) return;
      account.pinnedPlaylistIds = (account.pinnedPlaylistIds ?? []).filter(
        (id) => !playlistIds.includes(id)
      );
    });
    return this.pinnedPlaylistIds(accountId);
  },

  async logout(accountId: string) {
    await accountsDb.update((data) => {
      data[accountId].isLoggedIn = false;
      delete data[accountId].token;
      delete data[accountId].refreshToken;
    });
  },

  async remove(accountId: string) {
    await accountsDb.update((data) => {
      delete data[accountId];
    });
  },
};

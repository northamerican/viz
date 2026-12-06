import type {
  AccountDbItem,
  ItemType,
  Playlist,
  Playlists,
  PlaylistSummaries,
  Track,
} from "Viz";
import { AxiosInstance } from "axios";
import { google, Auth } from "googleapis";

export interface VizPlayer {
  #account: AccountDbItem;
  #axios?: AxiosInstance;
  #oauth2Client?: google.auth.OAuth2;

  getProfile(
    token: Auth.OAuth2Client | string
  ): Promise<{ id: string; displayName: string; profileUrl: string }>;
  login(code: string, refresh?: boolean): Promise<void>;
  getPlaylist(playlistId: string): Promise<Playlist>;
  /** The playlist's tracks without its details; can cost fewer API calls. */
  getPlaylistTracks(playlistId: string): Promise<Track[]>;
  getPlaylists(offset?: number): Promise<Playlists>;
  /** Summaries of specific playlists by id (for pins outside the first page). */
  getPlaylistSummaries(ids: string[]): Promise<PlaylistSummaries>;
}

export interface VizPlayerConstructable {
  new (accountId?: string): VizPlayer;
  authorize(): string;
}

export type Players = {
  [playerId: string]: {
    id: PlayerId;
    name: string;
    types: ItemType[];
  };
};

// export type PlayerId = keyof typeof players;
export type PlayerId = "spotify" | "youtube";

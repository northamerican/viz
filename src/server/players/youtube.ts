import { AccountsDb } from "../db/AccountsDb";
import { oauthUrl } from "../consts";
import { VizPlayer } from "../../types/VizPlayer";
import type { Playlist, PlaylistSummaries, PlaylistSummary, Track } from "Viz";
import players from "../../players";
import { tokenPath } from "../../consts";
import { google, type youtube_v3, Auth } from "googleapis";

const youtubeApi = google.youtube("v3");
const clientId = process.env.YOUTUBE_CLIENT_ID;
const clientSecret = process.env.YOUTUBE_CLIENT_SECRET;
const redirectUri = new URL(tokenPath(players.youtube.id), oauthUrl).href;

const oauth2Client = new google.auth.OAuth2(
  clientId,
  clientSecret,
  redirectUri
);

export default class YouTubePlayer implements VizPlayer {
  #account;

  constructor(accountId?: string) {
    this.#account = AccountsDb.account(accountId);
  }

  async getProfile(oauth2Client: Auth.OAuth2Client) {
    try {
      const channelResult = await youtubeApi.channels.list({
        auth: oauth2Client,
        part: ["snippet", "contentDetails", "contentOwnerDetails"],
        mine: true,
        maxResults: 50,
      });

      const channelInfo = channelResult.data.items?.[0];

      if (!channelInfo)
        throw new Error("Google account has no YouTube Channel");

      return {
        id: channelInfo.id,
        displayName: channelInfo.snippet.customUrl,
        profileUrl: `https://www.youtube.com/${channelInfo.snippet.customUrl}`,
      };
    } catch (error) {
      console.error(error);
      return Promise.reject(error);
    }
  }

  async login(code: string, refresh?: boolean) {
    try {
      if (refresh) {
        await oauth2Client.refreshAccessToken();
      }

      const { tokens } = await oauth2Client.getToken(code);
      oauth2Client.credentials = tokens;

      const { id, displayName, profileUrl } =
        await this.getProfile(oauth2Client);

      AccountsDb.add(id, {
        id,
        displayName,
        profileUrl,
        player: players.youtube.id,
        token: tokens.access_token,
        isLoggedIn: true,
        refreshToken: tokens.refresh_token || this.#account.refreshToken,
      });
    } catch (error) {
      console.error(error);
      return Promise.reject(error);
    }
  }

  static authorize() {
    const scopes = ["https://www.googleapis.com/auth/youtube.readonly"];
    const authUrl = oauth2Client.generateAuthUrl({
      access_type: "offline",
      scope: scopes,
      prompt: "consent select_account",
    });

    return authUrl;
  }

  async #refreshAndUpdateToken() {
    try {
      const { credentials } = await oauth2Client.refreshAccessToken();
      if (!credentials.access_token) {
        throw new Error();
      }
      AccountsDb.add(this.#account.id, {
        ...this.#account,
        token: credentials.access_token,
        isLoggedIn: true,
      });
      oauth2Client.credentials.access_token = credentials.access_token;
    } catch {
      AccountsDb.add(this.#account.id, {
        ...this.#account,
        isLoggedIn: false,
      });
      throw new Error("YouTube credentials expired. Please log in again.");
    }
  }

  // TODO pagination
  async getPlaylists() {
    const maxResults = 50;

    oauth2Client.credentials = {
      refresh_token: this.#account.refreshToken,
      access_token: this.#account.token,
    };

    await this.#refreshAndUpdateToken();

    try {
      const { data } = await youtubeApi.playlists.list({
        auth: oauth2Client,
        part: ["snippet"],
        mine: true,
        maxResults,
      });

      return {
        // offset: data.resultsPerPage and some math,
        // total: data.totalResults,
        items: data.items.map((item) => ({
          id: item.id,
          name: item.snippet.title,
          total: null as null,
        })),
      };
    } catch (error) {
      console.error(error);
      return Promise.reject(error);
    }
  }

  async #authorize() {
    oauth2Client.credentials = {
      refresh_token: this.#account.refreshToken,
      access_token: this.#account.token,
    };
    await this.#refreshAndUpdateToken();
  }

  /** All the playlist's items, 1 quota unit per 50. */
  async #fetchTracks(playlistId: string): Promise<Track[]> {
    const maxResults = 50;
    const allItems: youtube_v3.Schema$PlaylistItem[] = [];
    let pageToken: string | undefined;

    do {
      const { data } = await youtubeApi.playlistItems.list({
        playlistId,
        auth: oauth2Client,
        part: ["snippet"],
        maxResults,
        pageToken,
      });
      allItems.push(...data.items);
      pageToken = data.nextPageToken;
    } while (pageToken);

    return allItems.map((item) => ({
      id: item.id,
      player: players.youtube.id,
      artists: [item.snippet.videoOwnerChannelTitle],
      name: item.snippet.title,
      playerUrl: `https://youtu.be/${item.snippet.resourceId.videoId}`,
      videoId: item.snippet.resourceId.videoId,
      addedAt: new Date(item.snippet.publishedAt).getTime(),
    }));
  }

  // Errors aren't logged in here: the full gaxios error is ~100 lines.
  // Callers log them (telefunc for the UI, getNewTracks for the poller).

  /**
   * Just the tracks, skipping the playlists.list call for the name (1 quota
   * unit). For the periodic new-tracks check, which doesn't need the name.
   */
  async getPlaylistTracks(playlistId: string): Promise<Track[]> {
    await this.#authorize();
    return this.#fetchTracks(playlistId);
  }

  /** One call (1 quota unit) for up to 50 ids. */
  async getPlaylistSummaries(ids: string[]): Promise<PlaylistSummaries> {
    await this.#authorize();

    const { data } = await youtubeApi.playlists.list({
      auth: oauth2Client,
      id: ids,
      part: ["snippet", "contentDetails"],
      maxResults: 50,
    });

    const items: PlaylistSummary[] = (data.items ?? []).map((item) => ({
      id: item.id,
      name: item.snippet.title,
      total: item.contentDetails?.itemCount ?? null,
    }));
    // The call succeeded, so ids it left out are deleted or inaccessible.
    const found = new Set(items.map(({ id }) => id));
    const missingIds = ids.filter((id) => !found.has(id));

    return { items, missingIds };
  }

  async getPlaylist(playlistId: string): Promise<Playlist> {
    await this.#authorize();

    const [{ data }, tracks] = await Promise.all([
      youtubeApi.playlists.list({
        auth: oauth2Client,
        id: [playlistId],
        part: ["snippet"],
      }),
      this.#fetchTracks(playlistId),
    ]);

    return {
      id: playlistId,
      name: data.items[0].snippet.title,
      tracks,
      player: players.youtube.id,
      account: this.#account,
    };
  }
}

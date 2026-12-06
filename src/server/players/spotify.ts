import axios, { isAxiosError } from "axios";
import type { PlaylistSummary } from "Viz";
import querystring from "node:querystring";
import { AccountsDb } from "../db/AccountsDb";
import { oauthUrl } from "../consts";
import { VizPlayer } from "../../types/VizPlayer";
import players from "../../players";
import { tokenPath } from "../../consts";

const clientId = process.env.SPOTIFY_CLIENT_ID;
const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
const redirectUri = new URL(tokenPath(players.spotify.id), oauthUrl).href;

export default class SpotifyPlayer implements VizPlayer {
  #account;
  #axios;

  constructor(accountId?: string) {
    this.#account = AccountsDb.account(accountId);
    this.#axios = axios.create();

    this.#axios.interceptors.request.use(
      async (config) => {
        config.headers.Authorization ||= `Bearer ${this.#account?.token}`;
        return config;
      },
      (error) => Promise.reject(error)
    );

    this.#axios.interceptors.response.use(
      (response) => response,
      async (error) => {
        const originalRequest = error.config;

        if (error.response?.status === 401 && !originalRequest._retry) {
          originalRequest._retry = true;
          await this.login(null, true);
          originalRequest.headers.Authorization = `Bearer ${this.#account?.token}`;
          return this.#axios(originalRequest);
        }
        return Promise.reject(error);
      }
    );
  }

  async getProfile(token: string) {
    try {
      const { data } =
        await this.#axios.get<SpotifyApi.CurrentUsersProfileResponse>(
          "https://api.spotify.com/v1/me",
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

      return {
        id: data.id,
        displayName: data.display_name,
        profileUrl: data.external_urls.spotify,
      };
    } catch (error) {
      console.error(error);
      return Promise.reject(error);
    }
  }

  async login(code: string, refresh?: boolean) {
    try {
      const { data } = await this.#axios.post(
        "https://accounts.spotify.com/api/token",
        refresh
          ? {
              grant_type: "refresh_token",
              refresh_token: this.#account.refreshToken,
              client_id: clientId,
            }
          : {
              grant_type: "authorization_code",
              code,
              redirect_uri: redirectUri,
            },
        {
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            Authorization:
              "Basic " +
              Buffer.from(clientId + ":" + clientSecret).toString("base64"),
          },
        }
      );

      const { id, displayName, profileUrl } = await this.getProfile(
        data.access_token
      );

      this.#account = await AccountsDb.add(id, {
        id,
        displayName,
        profileUrl,
        player: players.spotify.id,
        token: data.access_token,
        isLoggedIn: true,
        refreshToken: data.refresh_token || this.#account.refreshToken,
      });
    } catch (error) {
      console.error(error);
      return Promise.reject(error);
    }
  }

  static authorize() {
    const scope = "user-read-private user-read-email playlist-read-private";

    return (
      "https://accounts.spotify.com/authorize?" +
      querystring.stringify({
        response_type: "code",
        client_id: clientId,
        scope: scope,
        redirect_uri: redirectUri,
      })
    );
  }

  // TODO pagination
  async getPlaylists(offset = 0) {
    try {
      const { data } =
        await this.#axios.get<SpotifyApi.ListOfCurrentUsersPlaylistsResponse>(
          "https://api.spotify.com/v1/me/playlists",
          {
            params: {
              offset,
            },
          }
        );

      return {
        // offset,
        // total,
        items: data.items.map(({ id, name, tracks }) => ({
          id,
          name,
          total: tracks.total,
        })),
      };
    } catch (error) {
      console.error(error);
      return Promise.reject(error);
    }
  }

  // No batch endpoint for playlists, so one call per id.
  async getPlaylistSummaries(ids: string[]) {
    const results = await Promise.allSettled(
      ids.map((id) =>
        this.#axios.get<SpotifyApi.PlaylistObjectFull>(
          `https://api.spotify.com/v1/playlists/${id}`,
          { params: { fields: "id,name,tracks.total" } }
        )
      )
    );

    const items: PlaylistSummary[] = [];
    const missingIds: string[] = [];

    results.forEach((result, i) => {
      if (result.status === "fulfilled") {
        const { id, name, tracks } = result.value.data;
        items.push({ id, name, total: tracks.total });
      } else if (
        isAxiosError(result.reason) &&
        result.reason.response?.status === 404
      ) {
        missingIds.push(ids[i]);
      } else {
        // Transient (network, 429, 5xx): keep the pin, skip it this time.
        console.error(`Pinned playlist ${ids[i]} lookup failed`, result.reason);
      }
    });

    return { items, missingIds };
  }

  async getPlaylist(playlistId: string) {
    const itemsMaxLimit = 50;

    try {
      const {
        data: {
          name,
          tracks: { total },
        },
      } = await this.#axios.get<SpotifyApi.PlaylistObjectFull>(
        `https://api.spotify.com/v1/playlists/${playlistId}`,
        {
          params: {
            fields: "name,tracks.total",
          },
        }
      );

      const callsCount = Math.ceil(total / itemsMaxLimit);
      const offsets = [...Array(callsCount).keys()];

      const playlistTrackResponses = await Promise.all(
        offsets.map((offset) =>
          this.#axios.get<SpotifyApi.PlaylistTrackResponse>(
            `https://api.spotify.com/v1/playlists/${playlistId}/tracks`,
            {
              params: {
                offset: offset * itemsMaxLimit,
                limit: itemsMaxLimit,
                fields: "items(added_at,track(id,name,artists,external_urls))",
              },
            }
          )
        )
      );

      const allTracks = playlistTrackResponses.flatMap(({ data }) => {
        return data.items.map((item) => ({
          id: item.track.id,
          player: players.spotify.id,
          artists: item.track.artists.map((artist) => artist.name),
          name: item.track.name,
          playerUrl: item.track.external_urls.spotify,
          addedAt: new Date(item.added_at).getTime(),
        }));
      });

      return {
        id: playlistId,
        name,
        tracks: allTracks,
        player: players.spotify.id,
        account: this.#account,
      };
    } catch (error) {
      console.error(error);
      return Promise.reject(error);
    }
  }

  // Spotify needs the playlist's track total to page through it anyway, and
  // has no daily quota, so this is just getPlaylist.
  async getPlaylistTracks(playlistId: string) {
    return (await this.getPlaylist(playlistId)).tracks;
  }
}

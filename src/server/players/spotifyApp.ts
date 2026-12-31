import axios, { isAxiosError } from "axios";

// App-only Spotify access (client-credentials grant): public catalog lookups
// with the app's keys, no user sign-in. Used for pasted track links.
const clientId = process.env.SPOTIFY_CLIENT_ID;
const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;

let token: { value: string; expiresAt: number } | null = null;

async function appToken() {
  // Refresh a minute early so a lookup never races the expiry.
  if (token && Date.now() < token.expiresAt - 60_000) return token.value;
  const { data } = await axios.post<{
    access_token: string;
    expires_in: number;
  }>(
    "https://accounts.spotify.com/api/token",
    new URLSearchParams({ grant_type: "client_credentials" }),
    { auth: { username: clientId, password: clientSecret } }
  );
  token = {
    value: data.access_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  };
  return token.value;
}

/** Name and artists of a Spotify track, or null if it doesn't exist. */
export async function spotifyAppTrack(
  id: string
): Promise<{ name: string; artists: string[] } | null> {
  try {
    const { data } = await axios.get<SpotifyApi.SingleTrackResponse>(
      `https://api.spotify.com/v1/tracks/${id}`,
      { headers: { Authorization: `Bearer ${await appToken()}` } }
    );
    return { name: data.name, artists: data.artists.map(({ name }) => name) };
  } catch (error) {
    if (isAxiosError(error) && [400, 404].includes(error.response?.status))
      return null;
    throw error;
  }
}

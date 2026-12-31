import { SettingsDb } from "../server/db/SettingsDb";
import type { VideoResult } from "../videoSearch";

type SearchResult = { results: VideoResult[] } | { error: string };

/** Search YouTube for videos to queue (no API quota spent). */
export async function onSearchVideos(query: string): Promise<SearchResult> {
  try {
    return {
      results: await SettingsDb.source.searchVideos(String(query ?? "")),
    };
  } catch (error) {
    console.error(`Searching for ${query} failed:`, error);
    return { error: "Search failed, try again" };
  }
}

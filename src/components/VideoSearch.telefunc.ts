import cp from "node:child_process";
import os from "node:os";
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

let localName: Promise<string | null> | undefined;

/**
 * This machine's .local (Bonjour) name, under which previews can embed
 * YouTube (it refuses pages opened by a private IP). macOS's LocalHostName is
 * the reliable one; os.hostname() can be a DHCP name like "mac.lan".
 */
export function onGetLocalName(): Promise<string | null> {
  localName ??= new Promise((resolve) => {
    const fallback = () => {
      const name = os.hostname();
      resolve(!name ? null : name.includes(".") ? name : `${name}.local`);
    };
    if (process.platform !== "darwin") return fallback();
    cp.execFile("scutil", ["--get", "LocalHostName"], (error, out) => {
      const name = String(out ?? "").trim();
      if (error || !name) fallback();
      else resolve(`${name}.local`);
    });
  });
  return localName;
}

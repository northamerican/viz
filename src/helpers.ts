export function trackArtistsJoin(artists: string[]) {
  return artists.join(", ");
}

/** m:ss, or h:mm:ss from an hour up (the whole stream can run that long). */
export const formatDuration = (seconds: number) => {
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const ss = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
};

/** Title/caption beside the player; the filler caption only for filler. */
export function nowPlayingText(
  track: { name: string; artists: string[] } | undefined,
  rangeType: "video" | "filler" | undefined,
) {
  if (track)
    return { name: track.name, artists: trackArtistsJoin(track.artists) };
  if (rangeType === "filler")
    return { name: "Standby", artists: "Filler between videos" };
  return null;
}

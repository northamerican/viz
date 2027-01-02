import { hlsSegmentPath, pinnedTargetDuration } from "./consts";
import { PlayoutDb } from "./db/PlayoutDb";
import { publish, withPlayout } from "./playout";

let warnedTargetDuration = 0;

export async function vizM3u8() {
  await publish();
  // Queued so this read can't swap in a stale session mid-write elsewhere.
  const { entries, startTime, offAir, clock } = await withPlayout(async () => {
    await PlayoutDb.read();
    return PlayoutDb.session;
  });
  const allDurations = entries.flatMap(({ durations }) => durations);
  const totalDuration = allDurations.reduce((total, d) => total + d, 0);

  // Apple requires TARGETDURATION to never change during a live playlist, so it
  // is pinned; it only grows if an older (pre-keyframe-forcing) encode is aired.
  const longestSegment = Math.ceil(Math.max(0, ...allDurations));
  const targetDuration = Math.max(pinnedTargetDuration, longestSegment);
  if (
    targetDuration > pinnedTargetDuration &&
    targetDuration > warnedTargetDuration
  ) {
    warnedTargetDuration = targetDuration;
    console.warn(
      `Segment of ${longestSegment}s exceeds pinned target duration; re-download that video to re-encode it.`
    );
  }

  // New clients join at the channel clock (what's airing now), but never closer
  // to the end than Apple's 3-target-duration live hold-back, so they start
  // with runway.
  const channelPosition = clock ?? Math.max(0, (Date.now() - startTime) / 1000);
  const startOffset = Math.min(
    channelPosition,
    Math.max(0, totalDuration - 3 * targetDuration)
  );

  const lines = [
    "#EXTM3U",
    "#EXT-X-VERSION:3",
    `#EXT-X-TARGETDURATION:${targetDuration}`,
    "#EXT-X-MEDIA-SEQUENCE:0",
    "#EXT-X-PLAYLIST-TYPE:EVENT",
    "#EXT-X-INDEPENDENT-SEGMENTS",
    `#EXT-X-START:TIME-OFFSET=${startOffset.toFixed(3)}`,
  ];

  entries.forEach((entry, entryIndex) => {
    entry.durations.forEach((duration, i) => {
      const segmentIndex =
        entry.type === "filler"
          ? (entry.firstSegment + i) % entry.loopLength
          : entry.firstSegment + i;
      // Timestamps restart at every entry and every filler loop.
      const isEntryStart = i === 0 && entryIndex > 0;
      const isLoopRestart =
        entry.type === "filler" && i > 0 && segmentIndex === 0;
      if (isEntryStart || isLoopRestart) lines.push("#EXT-X-DISCONTINUITY");
      // The trailing comma is required by the HLS spec (and enforced by tvOS).
      lines.push(`#EXTINF:${duration.toFixed(6)},`);
      lines.push(hlsSegmentPath(entry.videoId, segmentIndex));
    });
  });

  // Only after a long idle: tells players the stream is over (no endless spinner).
  if (offAir) lines.push("#EXT-X-ENDLIST");

  return lines.join("\n");
}

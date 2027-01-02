import type { QueueItem, Video } from "Viz";
import { isAirable } from "../queuePoint";
import { hlsSegmentPath, pinnedTargetDuration } from "./hlsConsts";

/**
 * A finished (VOD) playlist of a queue's airable songs, back to back, each
 * with only its encoded segments. The preview player plays it during drags;
 * `previewTime` (queuePoint.ts) maps a song point onto its timeline.
 */
export function previewM3u8(
  items: QueueItem[],
  getVideo: (videoId: string) => Video | null | undefined
): string {
  const airable = items
    .map((item) => ({ item, video: getVideo(item.videoId) }))
    .filter(({ item, video }) => isAirable({ ...item, video }));

  const longest = Math.ceil(
    Math.max(
      0,
      ...airable.flatMap(({ video }) => video!.segmentDurations ?? [])
    )
  );

  const lines = [
    "#EXTM3U",
    "#EXT-X-VERSION:3",
    `#EXT-X-TARGETDURATION:${Math.max(pinnedTargetDuration, longest)}`,
    "#EXT-X-MEDIA-SEQUENCE:0",
    "#EXT-X-PLAYLIST-TYPE:VOD",
    "#EXT-X-INDEPENDENT-SEGMENTS",
  ];

  airable.forEach(({ item, video }, itemIndex) => {
    // Timestamps restart at every song.
    if (itemIndex > 0) lines.push("#EXT-X-DISCONTINUITY");
    video!.segmentDurations!.forEach((duration, i) => {
      // The trailing comma is required by the HLS spec (and enforced by tvOS).
      lines.push(`#EXTINF:${duration.toFixed(6)},`);
      lines.push(hlsSegmentPath(item.videoId, i));
    });
  });

  lines.push("#EXT-X-ENDLIST");
  return lines.join("\n");
}

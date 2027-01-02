import type { WidescreenFit } from "./types/VizStore";

export const m3u8Path = "/m3u8";
export const hlsPath = "/hls";
/** Finished per-queue playlists (`/preview/<queueId>.m3u8`) for the drag preview. */
export const previewPath = "/preview";
/**
 * How far behind the listed stream end a remote assumes the host's player can
 * seek: Safari holds back ~3 target durations (~24 s) behind the live edge;
 * one more target duration (8 s) covers playlist and report lag. Past this a
 * remote starts a new session instead of seeking (and the host page, which
 * checks its own player's seekable end, does the same for remote seeks).
 */
export const liveHoldBackSec = 32;
export const eventsPath = "/events";
/** Beacon target for the host page's last ("gone") playhead report. */
export const playheadPath = "/playhead";
export const tokenPath = (playerId = "") => `/token/${playerId}`;

export const serverEventNames = [
  "accounts:write",
  "queues:write",
  "settings:write",
  "videos:write",
  "playout:write",
  "playhead:write",
] as const;

/** Carries a ControlCommand to the host page, the one playing to the TV. */
export const controlEventName = "control";

export const interstitalEveryTracksCount = 2;
export const dialogAlternateVideoCount = 6;
// How often open queues check their playlists for new tracks. Each check of a
// YouTube playlist costs ~1 quota unit per 50 tracks (+1), out of 10,000/day.
export const newTracksInterval = 5 * 60 * 1000;

export const maxQualityOptions = [
  { label: "2160p", value: 2160 },
  { label: "1440p", value: 1440 },
  { label: "1080p", value: 1080 },
  { label: "720p", value: 720 },
];

export const aspectRatioWide = 1.7777777777777777;
export const aspectRatioFull = 1.3333333333333333;

export const receiverAspectRatios = [
  {
    label: "16:9",
    value: aspectRatioWide,
  },
];

export const widescreenFitOptions: { label: string; value: WidescreenFit }[] = [
  { label: "Letterbox", value: "letterbox" },
  { label: "Hybrid", value: "hybrid" },
  { label: "Crop", value: "crop" },
];

/**
 * Share of the excess width cut from videos wider than the display: 0 keeps
 * the whole picture (letterboxed), 1 cuts the sides until it fills the display.
 * Hybrid on a 16:9 video on a 4:3 display gives 14:9, the broadcast compromise.
 */
export const widescreenFitCropAmount: Record<WidescreenFit, number> = {
  letterbox: 0,
  hybrid: 0.5,
  crop: 1,
};

export const displayAspectRatios = [
  {
    label: "16:9",
    value: aspectRatioWide,
  },
  {
    label: "4:3",
    value: aspectRatioFull,
  },
];

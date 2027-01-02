import { getLocalIp } from "./helpers";

// Pure HLS constants live apart so tests can import them without this module's
// LAN-IP and env side effects.
export { hlsSegmentPath, pinnedTargetDuration } from "./hlsConsts";

const localIp = getLocalIp();
if (!localIp) throw "Unable to determine local IP";

export const port = +process.env.PORT;
// Stream URLs use the LAN address because AirPlay receivers fetch them directly.
export const appUrl = `http://${localIp}:${port}/`;
// Listen on every interface: LAN for AirPlay receivers, loopback for the OAuth callback below.
export const listenHost = "0.0.0.0";
// Google rejects raw IP redirect URIs and Spotify rejects "localhost", so OAuth
// redirects always use the loopback IP literal. Sign in from this machine.
export const oauthUrl = `http://127.0.0.1:${port}/`;

// Dirs
export const projectRoot = new URL(import.meta.url + "/../../..").pathname;
// Outside public/ so production builds don't copy the videos (served at /hls).
export const hlsDir = `${projectRoot}media/hls/`;

// HLS / playout
// Main encoder forces a keyframe every hlsSegmentTime seconds, so segments stay
// ~6 s and TARGETDURATION can be pinned (Apple requires it never changes).
export const hlsSegmentTime = 6;
// Safari/AVFoundation abandons a live playlist that stays unchanged for more
// than ~1.5 × target duration (CoreMedia -12888, then -11866 "Stream ended
// unexpectedly"), even with plenty of listed media left. The release frontier
// below makes it grow by about one segment every hlsSegmentTime seconds.
//
// Segments are released on a channel clock, only up to this far ahead of it.
// Must exceed Safari's live hold-back (3 × target duration) so joining players
// have runway. Releasing everything as soon as it was encoded put the timeline
// far ahead of viewers, so every gap between downloads became filler that
// stayed in the timeline even after the next video was ready.
export const releaseLookaheadSec = 45;
// While the current video is still encoding, wait this long without growth
// before splicing in filler (stays under Safari's ~12 s tolerance).
export const fillerMidVideoKeepAliveMs = 10000;
// The channel clock advances at most this much per publish, so an unwatched
// channel (no playlist requests) pauses instead of airing the queue to nobody.
export const clockMaxCatchUpMs = 30000;
// End the stream after this long of continuous filler; it restarts on the next video.
export const offAirAfterMs = 120 * 60 * 1000;

// Filler: an ordinary video (downloaded/encoded like any other, cached in the
// videos db) whose segments are looped while nothing else is ready.
export const fillerVideoId = "pHmiUbt6ZzU";

// FFmpeg
export const sigtermCode = 255;
export const ffmpegLogLevel = "32"; // 32 = ffmpeg default
export const ffmpegThreadQueueSize = "1024";

// DB
export const dbDir = `${projectRoot}src/server/db/data/`;
export const accountsDbName = "accounts";
export const settingsDbName = "settings";
export const queuesDbName = "queues";
export const videosDbName = "videos";
export const playoutDbName = "playout";

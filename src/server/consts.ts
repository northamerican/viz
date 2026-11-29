import { getLocalIp } from "./helpers";

const localIp = getLocalIp();
if (!localIp) throw "Unable to determine local IP";

const isLocal = process.argv.includes("--local");
const localHost = process.env.LOCALHOST;
export const port = +process.env.PORT;
export const appHost = isLocal ? localHost : localIp;
export const appUrl = `http://${appHost}:${port}/`;
// Bind every interface in LAN mode so the loopback OAuth callback below is reachable.
export const listenHost = isLocal ? appHost : "0.0.0.0";
// Google rejects raw IP redirect URIs and Spotify rejects "localhost", so OAuth
// redirects always use the loopback IP literal. Sign in from this machine.
export const oauthUrl = `http://127.0.0.1:${port}/`;

// Dirs
export const projectRoot = new URL(import.meta.url + "/../../..").pathname;
export const hlsDir = `${projectRoot}public/hls/`;
export const hlsSegmentPath = (
  videoId: string,
  segmentIndex: number | string
) => `/hls/${videoId}/${videoId}${segmentIndex}.ts`;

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

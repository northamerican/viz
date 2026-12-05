import cp from "child_process";
import { join } from "path";
import ffmpegPath from "ffmpeg-static";
import { VideosDb } from "../db/VideosDb.ts";
import { getSegmentDurations, durationTotal } from "../helpers.ts";
import { aspectRatioFull, aspectRatioWide } from "../../consts.ts";
import {
  ffmpegLogLevel,
  ffmpegThreadQueueSize,
  hlsDir,
  hlsSegmentTime,
  sigtermCode,
} from "../consts.ts";
import { SettingsDb } from "../db/SettingsDb.ts";

type AnalysisProcessParams = {
  videoId: string;
  logToConsole: boolean;
};

type FilterProcessParams = AnalysisProcessParams & {
  sourceWidth: number;
  sourceHeight: number;
  cropWidth?: number;
  cropX?: number;
  measured_I: string;
  measured_TP: string;
  measured_LRA: string;
  measured_thresh: string;
  offset: string;
};

export async function analysisProcess({
  videoId,
  logToConsole,
}: AnalysisProcessParams): Promise<FilterProcessParams> {
  console.log(`Analyzing video ${videoId}...`);

  const hlsVideoDir = join(hlsDir, videoId);
  const videoFilePath = join(hlsVideoDir, `${videoId}.mp4`);
  const analysisProcess = cp.spawn(
    ffmpegPath,
    // prettier-ignore
    [
      "-i", videoFilePath,
      "-ss", "1", // Skip first second
      "-t", "60", // Limit 60 seconds
      "-vf", "cropdetect",
      "-af", "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json",
      "-f", "null",
      " -",
    ]
  );

  await VideosDb.editVideo(videoId, {
    pid: analysisProcess.pid,
  });

  const videoSizeRegex = /\s(\d+)x(\d+)[,\s]/;
  const cropdetectRegex = /w:(\d+).*x:(\d+)/;
  const cropdetectKey = "Parsed_cropdetect";
  const loudnormKey = "Parsed_loudnorm";
  const loudnormRegex = /{[\s\S]*}/;

  let videoInfoOutput: string;
  let cropdetectOutput: string;
  let loudnormOutput: string;

  analysisProcess.stderr.on("data", (data) => {
    const dataStr = data.toString();

    if (logToConsole) {
      console.debug(dataStr);
    }
    if (dataStr.includes(cropdetectKey) && cropdetectRegex.test(dataStr)) {
      cropdetectOutput = dataStr;
      return;
    }
    if (dataStr.includes(loudnormKey)) {
      loudnormOutput = dataStr.match(loudnormRegex);
      return;
    }
    if (videoSizeRegex.test(dataStr)) {
      videoInfoOutput = dataStr;
    }
  });

  return new Promise<FilterProcessParams>((resolve, reject) => {
    analysisProcess.on("close", async (code) => {
      if (code === sigtermCode) {
        return reject(sigtermCode);
      }
      // A throw inside this callback escapes the promise and crashes the server,
      // so fail explicitly when ffmpeg couldn't read the input.
      if (code !== 0 || !videoInfoOutput) {
        return reject(
          new Error(
            `Analysis failed (ffmpeg ${code}) for ${videoFilePath}` +
              (videoInfoOutput ? "" : ": no video stream info in output")
          )
        );
      }

      // Assumes square pixels (YouTube's are), like the aspect correction does.
      const [, sourceWidth, sourceHeight] = videoInfoOutput
        .match(videoSizeRegex)
        .map(Number);
      // Measured rather than matched on ffmpeg's "DAR 16:9", which it reduces
      // exactly (854x480 prints as DAR 427:240).
      const isWidescreen =
        Math.abs(sourceWidth / sourceHeight - aspectRatioWide) < 0.01;

      let cropWidth,
        cropX,
        measured_I,
        measured_TP,
        measured_LRA,
        measured_thresh,
        offset;

      if (isWidescreen) {
        try {
          const width = sourceWidth;

          const [, outputWidth, outputX] = cropdetectOutput
            .match(cropdetectRegex)
            .map(Number);

          // Account for pillarboxed 4:3 inside 16:9 videos with
          // artifacts making them appear a little narrower than they are.
          const maxAspectWidthThreshold = 0.05;
          const outputWidthRatio = width / outputWidth;
          const isPillarbox =
            Math.abs(outputWidthRatio - aspectRatioFull) <
            maxAspectWidthThreshold;

          if (isPillarbox) {
            [cropWidth, cropX] = [outputWidth, outputX];
          }
        } catch {
          //
        }
      }

      try {
        ({
          input_i: measured_I,
          input_tp: measured_TP,
          input_lra: measured_LRA,
          input_thresh: measured_thresh,
          target_offset: offset,
        } = JSON.parse(loudnormOutput));
      } catch {
        // TODO
      }

      return resolve({
        videoId,
        logToConsole,
        sourceWidth,
        sourceHeight,
        cropWidth,
        cropX,
        measured_I,
        measured_TP,
        measured_LRA,
        measured_thresh,
        offset,
      });
    });
  });
}

/**
 * Width to center-crop a picture to, cutting `cropAmount` of the width that
 * keeps it from filling the display (0 = letterbox, 1 = fill). Pictures no
 * wider than the display are left alone. Returns 0 for no crop.
 */
export function widescreenCropWidth(
  width: number,
  height: number,
  displayAspectRatio: number,
  cropAmount: number
) {
  const fillWidth = height * displayAspectRatio;
  if (!cropAmount || width <= fillWidth) return 0;
  // Floor to even: never wider than the picture, and valid for 4:2:0 chroma.
  const croppedWidth =
    2 * Math.floor((width - cropAmount * (width - fillWidth)) / 2);
  return croppedWidth < width ? croppedWidth : 0;
}

export async function filterProcess({
  videoId,
  logToConsole,
  sourceWidth,
  sourceHeight,
  cropWidth,
  cropX,
  measured_I,
  measured_TP,
  measured_LRA,
  measured_thresh,
  offset,
}: FilterProcessParams) {
  console.log(`Processing video ${videoId}...`);

  const hlsVideoDir = join(hlsDir, videoId);
  const videoFilePath = join(hlsVideoDir, `${videoId}.mp4`);
  const m3u8FilePath = join(hlsVideoDir, `${videoId}.m3u8`);
  const { aspectRatioCorrectionFactor, widescreenCropAmount } = SettingsDb;
  const { displayAspectRatio } = SettingsDb.settings;
  const shouldCrop = cropWidth && cropX;
  const shouldCorrectAspectRatio = aspectRatioCorrectionFactor !== 1;
  // Cut before the aspect correction stretch, measured on the picture left
  // after removing any pillarbox bars.
  const fitWidth = widescreenCropWidth(
    shouldCrop ? cropWidth : sourceWidth,
    sourceHeight,
    displayAspectRatio,
    widescreenCropAmount
  );
  const videoFilters = [
    shouldCrop ? `crop=${cropWidth}:ih:${cropX}:0` : "",
    fitWidth ? `crop=${fitWidth}:ih` : "",
    shouldCorrectAspectRatio
      ? `scale=2*round((iw*${aspectRatioCorrectionFactor})/2):ih`
      : "",
    "setsar=1",
  ]
    .filter(Boolean)
    .join(",");
  // Silent audio measures as -inf, which makes the second loudnorm pass fail.
  const shouldLoudnorm = [measured_I, measured_TP, offset].every((value) =>
    Number.isFinite(Number(value))
  );
  // An empty filter ("[0:a][a]") is an invalid graph; anull passes audio through.
  const audioFilters = shouldLoudnorm
    ? `loudnorm=I=-16:TP=-1.5:LRA=11:measured_I=${measured_I}:measured_TP=${measured_TP}:measured_LRA=${measured_LRA}:measured_thresh=${measured_thresh}:offset=${offset}:linear=true`
    : "anull";
  const filterComplex = `[0:v]${videoFilters}[v];[0:a]${audioFilters}[a]`;

  const filterProcess = cp.spawn(
    ffmpegPath,
    // prettier-ignore
    [
      "-loglevel", ffmpegLogLevel,
      "-thread_queue_size", ffmpegThreadQueueSize,
      "-i", videoFilePath,
      "-filter_complex", filterComplex,
      "-map", `[v]`, "-map", `[a]`,
      // loudnorm outputs 192kHz, which makes the AAC encoder pick 96kHz;
      // Apple requires AAC-LC at 48kHz or below for HLS playback.
      "-c:a", "aac", "-profile:a", "aac_low", "-ar", "48000", "-ac", "2",
      // A keyframe every hlsSegmentTime seconds gives uniform segments, so the
      // playlist's TARGETDURATION can stay pinned and every segment is seekable.
      "-force_key_frames", `expr:gte(t,n_forced*${hlsSegmentTime})`,
      "-start_number", "0",
      "-hls_time", String(hlsSegmentTime),
      "-hls_list_size", "0",
      "-f", "hls",
      m3u8FilePath,
    ]
  );

  await VideosDb.editVideo(videoId, {
    pid: filterProcess.pid,
  });

  filterProcess.stderr.on("data", async (data) => {
    const dataStr = data.toString();

    if (logToConsole) {
      console.debug(dataStr);
    }

    // Check for writing to file output
    const wroteToFileMsg = [".ts", "for writing"].every((str) =>
      dataStr.includes(str)
    );
    if (!wroteToFileMsg) return;

    // Write segments to video db as they are processed
    const segmentDurations = getSegmentDurations(m3u8FilePath);
    VideosDb.editVideo(videoId, {
      segmentDurations: segmentDurations,
      duration: segmentDurations.reduce(durationTotal, 0),
    });
  });

  let stderrTail = "";
  filterProcess.stderr.on("data", (data) => {
    stderrTail = (stderrTail + data.toString()).slice(-500);
  });

  return new Promise<void>((resolve, reject) => {
    filterProcess.on("close", async (code) => {
      if (code === sigtermCode) {
        return reject(sigtermCode);
      }

      const segmentDurations = getSegmentDurations(m3u8FilePath);
      // Previously a failed encode was still marked downloaded (with 0 segments).
      if (code !== 0 || !segmentDurations.length) {
        return reject(
          new Error(`Encoding failed (ffmpeg ${code}): ${stderrTail}`)
        );
      }
      await VideosDb.editVideo(videoId, {
        segmentDurations,
        duration: segmentDurations.reduce(durationTotal, 0),
        downloaded: true,
        downloading: false,
        pid: null,
      });

      resolve();
    });
  });
}

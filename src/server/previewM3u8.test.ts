import { test } from "node:test";
import assert from "node:assert/strict";
import type { QueueItem, Video } from "Viz";
import { previewM3u8 } from "./previewM3u8";

const item = (id: string, props: Partial<QueueItem> = {}) =>
  ({ id, videoId: `v${id}`, ...props }) as QueueItem;
const video = (segmentDurations: number[], props: Partial<Video> = {}) =>
  ({ segmentDurations, ...props }) as Video;

const build = (items: QueueItem[], videos: Record<string, Video>) =>
  previewM3u8(items, (id) => videos[id]).split("\n");

const extinfs = (lines: string[]) =>
  lines.filter((line) => line.startsWith("#EXTINF"));

test("lists airable items' encoded segments in order with a discontinuity between items", () => {
  const lines = build([item("a"), item("b", { removed: true }), item("c")], {
    va: video([6, 6]),
    vb: video([6]),
    vc: video([6, 5]),
  });
  assert.deepEqual(extinfs(lines), [
    "#EXTINF:6.000000,",
    "#EXTINF:6.000000,",
    "#EXTINF:6.000000,",
    "#EXTINF:5.000000,",
  ]);
  assert.equal(
    lines.filter((line) => line === "#EXT-X-DISCONTINUITY").length,
    1
  );
  const segments = lines.filter((line) => line.startsWith("/hls/"));
  assert.deepEqual(segments, [
    "/hls/va/va0.ts",
    "/hls/va/va1.ts",
    "/hls/vc/vc0.ts",
    "/hls/vc/vc1.ts",
  ]);
  const discontinuity = lines.indexOf("#EXT-X-DISCONTINUITY");
  assert.equal(lines[discontinuity + 2], "/hls/vc/vc0.ts");
});

test("is a finished VOD playlist", () => {
  const lines = build([item("a")], { va: video([6, 9.5]) });
  assert.equal(lines[0], "#EXTM3U");
  assert.ok(lines.includes("#EXT-X-PLAYLIST-TYPE:VOD"));
  assert.ok(!lines.some((line) => line.startsWith("#EXT-X-START")));
  assert.equal(lines.at(-1), "#EXT-X-ENDLIST");
  assert.ok(lines.includes("#EXT-X-TARGETDURATION:10"));
  const short = build([item("a")], { va: video([6]) });
  assert.ok(short.includes("#EXT-X-TARGETDURATION:8"));
});

test("a still-encoding video lists only its encoded segments", () => {
  const lines = build([item("a")], { va: video([6, 6, 6]) });
  assert.equal(extinfs(lines).length, 3);
  assert.ok(!lines.includes("/hls/va/va3.ts"));
  const none = build([item("a")], { va: video([]) });
  assert.equal(extinfs(none).length, 0);
  assert.equal(none.at(-1), "#EXT-X-ENDLIST");
});

test("skips errored items and items with no video", () => {
  const lines = build([item("a", { error: "x" }), item("b"), item("c")], {
    va: video([6]),
    vc: video([6], { error: "bad" }),
  });
  assert.equal(extinfs(lines).length, 0);
});

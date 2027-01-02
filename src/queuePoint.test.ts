import { test } from "node:test";
import assert from "node:assert/strict";
import type { PlayoutRange } from "Viz";
import {
  barPoint,
  encodedDuration,
  isAirable,
  nextPoint,
  planJump,
  previewTime,
  previousPoint,
  removedSkipTarget,
  streamTimeOf,
  visibleItems,
} from "./queuePoint";
import type { AirableItem } from "./queuePoint";

const item = (
  id: string,
  durations: number[] | null = [6, 6, 6],
  props: Partial<AirableItem> = {}
): AirableItem => ({
  id,
  removed: false,
  error: "",
  video: durations && { segmentDurations: durations, error: "" },
  ...props,
});

const range = (
  type: "video" | "filler",
  queueItemId: string | null,
  start: number,
  end: number,
  videoOffset = 0
): PlayoutRange => ({
  type,
  queueItemId,
  afterQueueItemId: null,
  start,
  end,
  videoOffset,
});

// a 18 s encoded, b 12 s, c removed, d 6 s.
const queue = [
  item("a", [6, 6, 6]),
  item("b", [6, 6]),
  item("c", [6, 6], { removed: true }),
  item("d", [6]),
];

test("encodedDuration sums segments; isAirable rejects removed, errored, video error, nothing encoded", () => {
  assert.equal(encodedDuration(item("a", [6, 6, 3]).video), 15);
  assert.equal(encodedDuration(null), 0);
  assert.equal(encodedDuration(undefined), 0);
  assert.equal(isAirable(item("a")), true);
  assert.equal(isAirable(item("a", [6], { removed: true })), false);
  assert.equal(isAirable(item("a", [6], { error: "boom" })), false);
  assert.equal(
    isAirable(item("a", [6], { video: { segmentDurations: [6], error: "x" } })),
    false
  );
  assert.equal(isAirable(item("a", [])), false);
  assert.equal(isAirable(item("a", null)), false);
});

test("barPoint: inside a video range", () => {
  const ranges = [range("video", "a", 0, 12)];
  assert.deepEqual(barPoint(ranges, queue, 5), { queueItemId: "a", time: 5 });
});

test("barPoint: mid-song start uses videoOffset", () => {
  const ranges = [range("video", "a", 0, 12, 30)];
  assert.deepEqual(barPoint(ranges, queue, 2), { queueItemId: "a", time: 32 });
});

test("barPoint: filler → next video start", () => {
  const ranges = [
    range("video", "a", 0, 12),
    range("filler", null, 12, 18),
    range("video", "b", 18, 30),
  ];
  assert.deepEqual(barPoint(ranges, queue, 14), { queueItemId: "b", time: 0 });
});

test("barPoint: filler with no later video walks on from the write head", () => {
  const ranges = [range("video", "a", 0, 12), range("filler", null, 12, 18)];
  assert.deepEqual(barPoint(ranges, queue, 14), { queueItemId: "a", time: 12 });
});

test("barPoint: past the listed end walks the queue", () => {
  const ranges = [range("video", "a", 0, 12)];
  assert.deepEqual(barPoint(ranges, queue, 12), { queueItemId: "a", time: 12 });
  assert.deepEqual(barPoint(ranges, queue, 20), { queueItemId: "b", time: 2 });
  assert.deepEqual(barPoint(ranges, queue, 31), { queueItemId: "d", time: 1 });
});

test("barPoint: no listed video walks from the first airable item", () => {
  assert.deepEqual(barPoint([], queue, 20), { queueItemId: "b", time: 2 });
  assert.deepEqual(barPoint([], queue, 0), { queueItemId: "a", time: 0 });
});

test("barPoint: past the end clamps", () => {
  const ranges = [range("video", "a", 0, 12)];
  assert.deepEqual(barPoint(ranges, queue, 999), { queueItemId: "d", time: 6 });
});

test("barPoint: nothing airable is null", () => {
  assert.equal(
    barPoint([], [item("a", null), item("b", [6], { removed: true })], 3),
    null
  );
});

test("streamTimeOf: listed points only", () => {
  const ranges = [
    range("video", "a", 0, 12, 6),
    range("filler", null, 12, 18),
    range("video", "a", 18, 24, 18),
  ];
  assert.equal(streamTimeOf(ranges, { queueItemId: "a", time: 8 }), 2);
  assert.equal(streamTimeOf(ranges, { queueItemId: "a", time: 20 }), 20);
  assert.equal(streamTimeOf(ranges, { queueItemId: "a", time: 3 }), null);
  assert.equal(streamTimeOf(ranges, { queueItemId: "a", time: 30 }), null);
  assert.equal(streamTimeOf(ranges, { queueItemId: "b", time: 0 }), null);
});

test("planJump: listed and seekable → seek; listed but past seekableEnd → session; other queue → session", () => {
  const ranges = [range("video", "a", 0, 12)];
  const point = { queueId: "q", queueItemId: "a", time: 5 };
  assert.deepEqual(planJump(point, "q", ranges, 10), { kind: "seek", time: 5 });
  assert.deepEqual(planJump(point, "q", ranges, 4), { kind: "session", point });
  assert.deepEqual(planJump(point, "other", ranges, 10), {
    kind: "session",
    point,
  });
  assert.deepEqual(planJump(point, null, ranges, 10), {
    kind: "session",
    point,
  });
  const unlisted = { queueId: "q", queueItemId: "b", time: 0 };
  assert.deepEqual(planJump(unlisted, "q", ranges, 10), {
    kind: "session",
    point: unlisted,
  });
});

test("planJump: a remote never plans a seek into the hold-back", () => {
  const ranges = [range("video", "a", 0, 60)];
  const point = { queueId: "q", queueItemId: "a", time: 50 };
  // Listed end 60 minus liveHoldBackSec (24): 36.
  assert.deepEqual(planJump(point, "q", ranges, 36), {
    kind: "session",
    point,
  });
});

test("nextPoint skips removed and errored", () => {
  const items = [
    item("a"),
    item("b", [6], { error: "boom" }),
    item("c", [6], { removed: true }),
    item("d"),
  ];
  assert.deepEqual(nextPoint(items, "a"), { queueItemId: "d", time: 0 });
  assert.deepEqual(nextPoint(items, null), { queueItemId: "a", time: 0 });
  assert.equal(nextPoint(items, "d"), null);
});

test("previousPoint restarts past 3 s, else previous airable", () => {
  const items = [item("a"), item("b", [6], { removed: true }), item("c")];
  assert.deepEqual(previousPoint(items, { queueItemId: "c", time: 4 }), {
    queueItemId: "c",
    time: 0,
  });
  assert.deepEqual(previousPoint(items, { queueItemId: "c", time: 3 }), {
    queueItemId: "a",
    time: 0,
  });
  assert.deepEqual(previousPoint(items, { queueItemId: "a", time: 1 }), {
    queueItemId: "a",
    time: 0,
  });
  assert.equal(previousPoint(items, null), null);
});

test("previousPoint: before the session's first song is still a target", () => {
  // The stream may start at b; the queue order still puts a before it.
  const items = [item("a"), item("b"), item("c")];
  assert.deepEqual(previousPoint(items, { queueItemId: "b", time: 1 }), {
    queueItemId: "a",
    time: 0,
  });
});

test("previewTime skips non-airable items and counts only encoded time", () => {
  const items = [
    item("a", [6, 6]), // still encoding: only 12 s so far
    item("b", [6], { removed: true }),
    item("c", [6, 6]),
  ];
  assert.equal(previewTime(items, { queueItemId: "a", time: 5 }), 5);
  assert.equal(previewTime(items, { queueItemId: "c", time: 2 }), 14);
  assert.equal(previewTime(items, { queueItemId: "b", time: 0 }), null);
  assert.equal(previewTime(items, { queueItemId: "x", time: 0 }), null);
});

test("visibleItems keeps removed items only while they're in the ranges", () => {
  const items = [
    item("a"),
    item("x", [6], { removed: true }),
    item("y", [6], { removed: true }),
    item("b"),
  ];
  const ranges = [range("video", "a", 0, 6), range("video", "x", 6, 12)];
  assert.deepEqual(
    visibleItems(items, ranges).map(({ id }) => id),
    ["a", "x", "b"]
  );
  assert.deepEqual(
    visibleItems(items, []).map(({ id }) => id),
    ["a", "b"]
  );
});

// a 0-6, filler 6-8, x (removed) 8-14, b 14-20.
const skipRanges = [
  range("video", "a", 0, 6),
  range("filler", null, 6, 8),
  range("video", "x", 8, 14),
  range("video", "b", 14, 20),
];
const skipItems = [item("a"), item("x", [6], { removed: true }), item("b")];
const at = (time: number) => ({
  range: skipRanges.find(({ start, end }) => time >= start && time < end)!,
  time,
});

test("removedSkipTarget: null on a kept song or filler", () => {
  assert.equal(removedSkipTarget(skipRanges, skipItems, at(2)), null);
  assert.equal(removedSkipTarget(skipRanges, skipItems, at(6.5)), null);
  assert.equal(removedSkipTarget(skipRanges, skipItems, at(15)), null);
});

test("removedSkipTarget: next kept listed range", () => {
  assert.deepEqual(removedSkipTarget(skipRanges, skipItems, at(9)), {
    kind: "stream",
    time: 14,
  });
});

test("removedSkipTarget: looks ahead", () => {
  assert.deepEqual(removedSkipTarget(skipRanges, skipItems, at(7.8)), {
    kind: "stream",
    time: 14,
  });
  assert.equal(removedSkipTarget(skipRanges, skipItems, at(7.5)), null);
});

test("removedSkipTarget: nothing later listed → next airable, else Standby", () => {
  const ranges = [range("video", "a", 0, 6), range("video", "x", 6, 12)];
  const x = item("x", [6], { removed: true });
  const current = { range: ranges[1], time: 7 };
  assert.deepEqual(
    removedSkipTarget(ranges, [item("a"), x, item("b")], current),
    { kind: "item", point: { queueItemId: "b", time: 0 } }
  );

  // Nothing airable later, but the stream lists filler after it.
  const withFiller = [...ranges, range("filler", null, 12, 18)];
  assert.deepEqual(removedSkipTarget(withFiller, [item("a"), x], current), {
    kind: "stream",
    time: 12,
  });

  // Nothing listed after it yet.
  assert.equal(removedSkipTarget(ranges, [item("a"), x], current), null);
});

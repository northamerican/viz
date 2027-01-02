import { test } from "node:test";
import assert from "node:assert/strict";
import type { PlayoutRange, QueueItemWithVideo } from "Viz";
import { itemProgress, played, upNext } from "./guestQueue";

const range = (
  queueItemId: string | null,
  start: number,
  end: number,
  type: PlayoutRange["type"] = "video"
): PlayoutRange => ({
  type,
  queueItemId,
  afterQueueItemId: null,
  start,
  end,
  videoOffset: 0,
});

const item = (
  id: string,
  props: Partial<QueueItemWithVideo> = {}
): QueueItemWithVideo =>
  ({
    id,
    type: "track",
    removed: false,
    track: { id, name: id, artists: [] },
    video: { duration: 100 },
    ...props,
  }) as QueueItemWithVideo;

// a: 0–50, filler 50–60, a again 60–110, b 110–200
const ranges = [
  range("a", 0, 50),
  range(null, 50, 60, "filler"),
  range("a", 60, 110),
  range("b", 110, 200),
];

test("progress counts the item's own ranges, skipping filler", () => {
  assert.deepEqual(itemProgress(ranges, "a", 20, 100), {
    elapsed: 20,
    duration: 100,
  });
  assert.deepEqual(itemProgress(ranges, "a", 55, 100), {
    elapsed: 50,
    duration: 100,
  });
  assert.deepEqual(itemProgress(ranges, "a", 70, 100), {
    elapsed: 60,
    duration: 100,
  });
});

test("progress duration covers what's released when the video is still encoding", () => {
  assert.deepEqual(itemProgress(ranges, "b", 120, 0), {
    elapsed: 10,
    duration: 90,
  });
});

test("up next is what follows the current item", () => {
  const items = [item("a"), item("b"), item("c")];
  assert.deepEqual(
    upNext(items, ranges, "a", 20).map(({ id }) => id),
    ["b", "c"]
  );
});

test("up next hides interstitials and items that won't air", () => {
  const items = [
    item("a"),
    item("i", { type: "interstitial" }),
    item("r", { removed: true }),
    item("e", { error: "nope" }),
    item("v", { video: { error: "bad" } as QueueItemWithVideo["video"] }),
    item("c"),
  ];
  assert.deepEqual(
    upNext(items, ranges, "a", 20).map(({ id }) => id),
    ["c"]
  );
});

test("in standby, up next starts after the last item that aired", () => {
  const items = [item("a"), item("b"), item("c")];
  // Filler at 55: last video before it was a.
  assert.deepEqual(
    upNext(items, ranges, null, 55).map(({ id }) => id),
    ["b", "c"]
  );
});

test("before anything airs, up next is every song", () => {
  const items = [item("a"), item("b")];
  assert.deepEqual(
    upNext(items, [], null, null).map(({ id }) => id),
    ["a", "b"]
  );
});

test("in standby, a removed last item doesn't restart up next from the top", () => {
  // b aired last (110–200) but was removed: the client queue no longer has it.
  const items = [item("a"), item("c")];
  assert.deepEqual(
    upNext(items, ranges, null, 205).map(({ id }) => id),
    ["c"]
  );
});

test("played lists songs before the current one that started, oldest first", () => {
  const items = [item("x"), item("a"), item("b"), item("c")];
  // x never aired (e.g. it errored before streaming).
  assert.deepEqual(
    played(items, ranges, "b", 120).map(({ id }) => id),
    ["a"]
  );
});

test("played includes the last song in standby, and none before anything airs", () => {
  const items = [item("a"), item("b"), item("c")];
  assert.deepEqual(
    played(items, ranges, null, 55).map(({ id }) => id),
    ["a"]
  );
  assert.deepEqual(played(items, [], null, null), []);
});

test("played keeps songs removed after they aired, but not interstitials", () => {
  const items = [
    item("a", { removed: true }),
    item("i", { type: "interstitial" }),
    item("b"),
  ];
  const withInterstitial = [
    range("a", 0, 50),
    range("i", 50, 60),
    range("b", 60, 100),
  ];
  assert.deepEqual(
    played(items, withInterstitial, "b", 70).map(({ id }) => id),
    ["a"]
  );
});

test("played includes earlier songs from before this stream started", () => {
  // A new stream started at c (e.g. a jump): a and b aired in an earlier
  // stream, so the current ranges don't mention them.
  const encoded = { video: { duration: 100, segmentDurations: [50, 50] } };
  const items = [
    item("a", encoded),
    item("b", encoded),
    item("e", { ...encoded, error: "download failed" }),
    item("c", encoded),
  ];
  assert.deepEqual(
    played(items, [range("c", 0, 100)], "c", 10).map(({ id }) => id),
    ["a", "b"]
  );
});

test("after skipping back, songs that come up again aren't also listed as played", () => {
  const items = [item("a"), item("b")];
  // b aired (110–200), then the host went back to a.
  assert.deepEqual(played(items, ranges, "a", 20), []);
  assert.deepEqual(
    upNext(items, ranges, "a", 20).map(({ id }) => id),
    ["b"]
  );
});

test("progress of a song resumed mid-way starts at its video offset", () => {
  const resumed: PlayoutRange[] = [
    {
      type: "video",
      queueItemId: "b",
      start: 0,
      end: 10,
      videoOffset: 12,
      afterQueueItemId: null,
    },
  ];
  assert.deepEqual(itemProgress(resumed, "b", 4, 60), {
    elapsed: 16,
    duration: 60,
  });
});

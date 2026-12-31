import { test } from "node:test";
import assert from "node:assert/strict";
import type { PlayoutRange, QueueItemWithVideo } from "Viz";
import { itemProgress, upNext } from "./guestQueue";

const range = (
  queueItemId: string | null,
  start: number,
  end: number,
  type: PlayoutRange["type"] = "video"
): PlayoutRange => ({ type, queueItemId, afterQueueItemId: null, start, end });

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

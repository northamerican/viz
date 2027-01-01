import { test } from "node:test";
import assert from "node:assert/strict";
import type { PlayoutEntry, PlayoutSession, QueueItem, Video } from "Viz";
import { listedSegments } from "./playoutSegments";
import { summarize } from "./playoutSummary";

const session = (
  entries: PlayoutEntry[],
  startAt: PlayoutSession["startAt"] = null
): PlayoutSession => ({
  id: "s",
  queueId: "q",
  startTime: 0,
  entries,
  cursorQueueItemId: null,
  lastAppendAt: 0,
  clock: 0,
  clockAt: 0,
  offAir: false,
  startAt,
});

const entry = (props: Partial<PlayoutEntry>): PlayoutEntry => ({
  type: "video",
  queueItemId: "b",
  videoId: "vb",
  firstSegment: 0,
  durations: [6],
  startedAt: 0,
  ...props,
});

const slot = (videoId = "vb") => ({
  item: { id: "b" } as QueueItem,
  video: { id: videoId } as Video,
});

test("listedSegments counts the start offset when nothing is published yet", () => {
  const s = session([], { queueItemId: "b", videoId: "vb", segment: 2 });
  assert.equal(listedSegments(s, slot()), 2);
});

test("listedSegments adds published segments to the start offset", () => {
  const s = session(
    [entry({ firstSegment: 2, durations: [6, 6, 6] })],
    { queueItemId: "b", videoId: "vb", segment: 2 }
  );
  assert.equal(listedSegments(s, slot()), 5);
});

test("listedSegments ignores a start for another video", () => {
  const s = session([], { queueItemId: "b", videoId: "other", segment: 2 });
  assert.equal(listedSegments(s, slot()), 0);
});

test("summarize carries each video entry's offset, and 0 for filler", () => {
  const s = session([
    entry({ videoOffset: 12, durations: [6, 6] }),
    entry({
      type: "filler",
      queueItemId: null,
      videoId: "f",
      durations: [6],
    }),
  ]);
  const { ranges } = summarize(s);
  assert.deepEqual(
    ranges.map((r) => r.videoOffset),
    [12, 0]
  );
});

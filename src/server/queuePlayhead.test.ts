import { test } from "node:test";
import assert from "node:assert/strict";
import type {
  PlayoutEntry,
  PlayoutSession,
  QueueItem,
  Queue,
  QueuePlayhead,
  Video,
} from "Viz";
import {
  playheadAt,
  resumePoint,
  segmentAt,
  sessionStart,
  tvStreamTime,
} from "./queuePlayhead";
import type { ServedPlayhead } from "../playhead";

const item = (id: string, props: Partial<QueueItem> = {}): QueueItem =>
  ({
    id,
    type: "track",
    removed: false,
    videoId: `v${id}`,
    ...props,
  }) as QueueItem;

const video = (id: string, props: Partial<Video> = {}): Video =>
  ({
    id,
    segmentDurations: [6, 6, 6],
    downloaded: true,
    error: "",
    ...props,
  }) as Video;

const videoEntry = (
  queueItemId: string,
  durations: number[],
  props: Partial<PlayoutEntry> = {}
): PlayoutEntry =>
  ({
    type: "video",
    queueItemId,
    videoId: `v${queueItemId}`,
    firstSegment: 0,
    durations,
    startedAt: 0,
    ...props,
  }) as PlayoutEntry;

const fillerEntry = (durations: number[]): PlayoutEntry =>
  ({
    type: "filler",
    queueItemId: null,
    videoId: "filler",
    firstSegment: 0,
    durations,
    startedAt: 0,
  }) as PlayoutEntry;

const session = (entries: PlayoutEntry[]): PlayoutSession =>
  ({ id: "s", queueId: "q", entries }) as PlayoutSession;

const videos: Record<string, Video> = {
  va: video("va"),
  vb: video("vb"),
  vc: video("vc"),
};
const getVideo = (id: string) => videos[id] ?? null;

test("segmentAt finds the segment containing a time", () => {
  assert.equal(segmentAt([6, 6, 6], 0), 0);
  assert.equal(segmentAt([6, 6, 6], 6), 1);
  assert.equal(segmentAt([6, 6, 6], 17.9), 2);
  assert.equal(segmentAt([6, 6, 6], 18), null);
});

test("playheadAt adds the run's video offset to the time into the run", () => {
  const s = session([
    videoEntry("a", [6, 6, 6, 6, 6]),
    videoEntry("b", [6, 6], { videoOffset: 12, firstSegment: 2 }),
  ]);
  assert.deepEqual(playheadAt(s, 35), {
    queueItemId: "b",
    videoId: "vb",
    time: 17,
  });
});

test("playheadAt in filler is the end of the video before it", () => {
  const s = session([videoEntry("b", [6, 6, 6]), fillerEntry([6, 6])]);
  assert.deepEqual(playheadAt(s, 20), {
    queueItemId: "b",
    videoId: "vb",
    time: 18,
  });
});

test("playheadAt in filler spliced mid-video is the end of what aired", () => {
  const s = session([videoEntry("b", [6, 6]), fillerEntry([6, 6])]);
  assert.deepEqual(playheadAt(s, 14), {
    queueItemId: "b",
    videoId: "vb",
    time: 12,
  });
});

test("playheadAt at exactly an entry's end lands in the next entry", () => {
  const s = session([videoEntry("a", [6, 6]), videoEntry("b", [6, 6])]);
  assert.deepEqual(playheadAt(s, 12), {
    queueItemId: "b",
    videoId: "vb",
    time: 0,
  });
  assert.deepEqual(playheadAt(s, 11.9)?.queueItemId, "a");
});

test("playheadAt in filler before any video, or in an empty session, is null", () => {
  assert.equal(playheadAt(session([fillerEntry([6, 6])]), 3), null);
  assert.equal(playheadAt(session([]), 0), null);
});

test("playheadAt past the end of the session is null", () => {
  const s = session([videoEntry("a", [6, 6])]);
  assert.equal(playheadAt(s, 12), null);
});

const playhead = (
  queueItemId: string,
  time: number,
  videoId = `v${queueItemId}`
): QueuePlayhead => ({ queueItemId, videoId, time });

const items = () => [item("a"), item("b"), item("c")];

test("resumePoint starts mid-song at the segment containing the time", () => {
  assert.deepEqual(resumePoint(items(), playhead("b", 13), getVideo), {
    cursorQueueItemId: "a",
    startAt: { queueItemId: "b", videoId: "vb", segment: 2 },
  });
});

test("resumePoint in the first segment of the first song starts at the top", () => {
  assert.deepEqual(resumePoint(items(), playhead("a", 3), getVideo), {
    cursorQueueItemId: null,
    startAt: null,
  });
});

test("resumePoint for a removed song moves on to the next airable one", () => {
  const list = [item("a"), item("b", { removed: true }), item("c")];
  assert.deepEqual(resumePoint(list, playhead("b", 13), getVideo), {
    cursorQueueItemId: "b",
    startAt: null,
  });
});

test("resumePoint for an errored song or video moves on to the next", () => {
  const list = [item("a"), item("b", { error: "bad" }), item("c")];
  assert.deepEqual(resumePoint(list, playhead("b", 13), getVideo), {
    cursorQueueItemId: "b",
    startAt: null,
  });
  const broken = (id: string) =>
    id === "vb" ? video("vb", { error: "bad" }) : getVideo(id);
  assert.deepEqual(resumePoint(items(), playhead("b", 13), broken), {
    cursorQueueItemId: "b",
    startAt: null,
  });
});

test("resumePoint when the last song is removed leaves the cursor at it", () => {
  const list = [item("a"), item("b"), item("c", { removed: true })];
  assert.deepEqual(resumePoint(list, playhead("c", 3), getVideo), {
    cursorQueueItemId: "c",
    startAt: null,
  });
});

test("resumePoint plays a song from 0 when its video changed", () => {
  const list = [item("a"), item("b", { videoId: "vb2" }), item("c")];
  assert.deepEqual(resumePoint(list, playhead("b", 13, "vb"), getVideo), {
    cursorQueueItemId: "a",
    startAt: null,
  });
});

test("resumePoint plays a song from 0 when its video is missing", () => {
  assert.deepEqual(resumePoint(items(), playhead("b", 13), () => null), {
    cursorQueueItemId: "a",
    startAt: null,
  });
});

test("resumePoint past the end of a downloaded video moves on to the next song", () => {
  assert.deepEqual(resumePoint(items(), playhead("b", 20), getVideo), {
    cursorQueueItemId: "b",
    startAt: null,
  });
});

test("resumePoint past the segments of a still-downloading video starts it from 0", () => {
  const downloading = (id: string) =>
    id === "vb" ? video("vb", { downloaded: false }) : getVideo(id);
  assert.deepEqual(resumePoint(items(), playhead("b", 20), downloading), {
    cursorQueueItemId: "a",
    startAt: null,
  });
});

test("resumePoint with no playhead, or a song not in the queue, starts at the top", () => {
  const top: ReturnType<typeof resumePoint> = {
    cursorQueueItemId: null,
    startAt: null,
  };
  assert.deepEqual(resumePoint(items(), null, getVideo), top);
  assert.deepEqual(resumePoint(items(), playhead("zzz", 5), getVideo), top);
});

const hostReport = (props: Partial<ServedPlayhead> = {}): ServedPlayhead => ({
  tabId: "t",
  sessionId: "s",
  time: 40,
  paused: false,
  gone: false,
  ageMs: 0,
  ...props,
});

test("tvStreamTime follows a host report for this session", () => {
  const s = session([videoEntry("a", Array(10).fill(6))]);
  assert.equal(tvStreamTime(s, hostReport({ time: 40, ageMs: 2000 }), 1e6), 42);
});

test("tvStreamTime uses the channel clock when the host reports another session", () => {
  const now = 1e6;
  const s = {
    ...session([videoEntry("a", Array(20).fill(6))]),
    clock: 100,
    clockAt: now - 3000,
  } as PlayoutSession;
  assert.equal(tvStreamTime(s, hostReport({ sessionId: "other" }), now), 103);
});

test("tvStreamTime holds a paused host at its time", () => {
  const s = session([videoEntry("a", Array(10).fill(6))]);
  assert.equal(
    tvStreamTime(s, hostReport({ paused: true, ageMs: 60000 }), 1e6),
    40
  );
});

test("tvStreamTime past the end of the stream stays inside the last range", () => {
  const s = session([videoEntry("b", [6, 6]), fillerEntry([6, 6])]);
  const time = tvStreamTime(s, hostReport({ time: 1000, paused: true }), 1e6)!;
  assert.ok(time < 24 && time > 23.99);
  assert.deepEqual(playheadAt(s, time), {
    queueItemId: "b",
    videoId: "vb",
    time: 12,
  });
});

test("tvStreamTime is null with neither host nor clock", () => {
  assert.equal(tvStreamTime(session([videoEntry("a", [6])]), null, 1e6), null);
});

test("sessionStart from an item puts the cursor on the item before it", () => {
  const queue = { items: [item("a"), item("b"), item("c")] } as Queue;
  assert.deepEqual(
    sessionStart(queue, { from: "item", queueItemId: "b" }, getVideo),
    { cursorQueueItemId: "a", startAt: null }
  );
  assert.deepEqual(
    sessionStart(queue, { from: "item", queueItemId: "a" }, getVideo),
    { cursorQueueItemId: null, startAt: null }
  );
});

test("sessionStart from an item that is no longer in the queue throws", () => {
  const queue = { items: [item("a")] } as Queue;
  assert.throws(
    () => sessionStart(queue, { from: "item", queueItemId: "zzz" }, getVideo),
    /no longer in the queue/
  );
});

test("sessionStart item with time starts at that segment", () => {
  const queue = { items: [item("a"), item("b")] } as Queue;
  assert.deepEqual(
    sessionStart(queue, { from: "item", queueItemId: "b", time: 7 }, getVideo),
    {
      cursorQueueItemId: "a",
      startAt: { queueItemId: "b", videoId: "vb", segment: 1 },
    }
  );
});

test("sessionStart item with time 0 or no time starts the song from 0", () => {
  const queue = { items: [item("a"), item("b")] } as Queue;
  const expected = { cursorQueueItemId: "a", startAt: null as null };
  assert.deepEqual(
    sessionStart(queue, { from: "item", queueItemId: "b", time: 0 }, getVideo),
    expected
  );
  assert.deepEqual(
    sessionStart(queue, { from: "item", queueItemId: "b" }, getVideo),
    expected
  );
});

test("sessionStart item with time on a removed item skips it", () => {
  const queue = {
    items: [item("a"), item("b", { removed: true })],
  } as Queue;
  assert.deepEqual(
    sessionStart(queue, { from: "item", queueItemId: "b", time: 7 }, getVideo),
    { cursorQueueItemId: "b", startAt: null }
  );
});

test("sessionStart from the top has no cursor and no start", () => {
  const queue = { items: [item("a")] } as Queue;
  assert.deepEqual(sessionStart(queue, { from: "top" }, getVideo), {
    cursorQueueItemId: null,
    startAt: null,
  });
});

test("sessionStart from the playhead resumes the saved song", () => {
  const queue = {
    items: [item("a"), item("b")],
    playhead: { queueItemId: "b", videoId: "vb", time: 7 },
  } as Queue;
  assert.deepEqual(sessionStart(queue, { from: "playhead" }, getVideo), {
    cursorQueueItemId: "a",
    startAt: { queueItemId: "b", videoId: "vb", segment: 1 },
  });
});

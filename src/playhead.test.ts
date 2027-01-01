import { test } from "node:test";
import assert from "node:assert/strict";
import type { PlayoutRange } from "Viz";
import {
  acceptsReport,
  isHostHostname,
  isPlayheadReport,
  pagePosition,
  playheadReportFrom,
  type PlayheadReport,
  type ServedPlayhead,
  resolveStreamTime,
  skipFillerTime,
  syncClockToHost,
  type ReceivedClock,
  type ReceivedPlayhead,
} from "./playhead";

const now = 10_000;
const host = (props: Partial<ReceivedPlayhead> = {}): ReceivedPlayhead => ({
  tabId: "a",
  sessionId: "s",
  time: 100,
  paused: false,
  gone: false,
  ageMs: 1000,
  receivedAt: 9_000,
  ...props,
});
const clock = (props: Partial<ReceivedClock> = {}): ReceivedClock => ({
  sessionId: "s",
  time: 50,
  ageMs: 0,
  receivedAt: 10_000,
  ...props,
});

test("uses host time, extrapolated while playing", () => {
  assert.equal(resolveStreamTime("s", host(), null, now), 102);
});

test("does not advance a paused host", () => {
  assert.equal(
    resolveStreamTime("s", host({ paused: true, ageMs: 200_000 }), null, now),
    100
  );
});

test("ignores host from another session", () => {
  assert.equal(
    resolveStreamTime("s", host({ sessionId: "old" }), clock(), now),
    50
  );
});

test("ignores a gone host", () => {
  assert.equal(resolveStreamTime("s", host({ gone: true }), clock(), now), 50);
});

test("ignores a stale host", () => {
  assert.equal(
    resolveStreamTime("s", host({ ageMs: 299_500 }), clock(), now),
    50
  );
});

test("extrapolates the clock", () => {
  assert.equal(
    resolveStreamTime(
      "s",
      null,
      clock({ ageMs: 2000, receivedAt: 9_000 }),
      now
    ),
    53
  );
});

test("ignores a clock from another session", () => {
  assert.equal(
    resolveStreamTime("s", null, clock({ sessionId: "old" }), now),
    null
  );
});

test("returns null with nothing", () => {
  assert.equal(resolveStreamTime(null, host(), clock(), now), null);
  assert.equal(resolveStreamTime("s", null, null, now), null);
});

test("only loopback hostnames are the host", () => {
  for (const name of ["127.0.0.1", "localhost", "[::1]"])
    assert.equal(isHostHostname(name), true, name);
  for (const name of ["192.168.68.112", "viz.local", ""])
    assert.equal(isHostHostname(name), false, name);
});

const report = (props: Partial<PlayheadReport> = {}): PlayheadReport => ({
  tabId: "a",
  sessionId: "s",
  time: 100,
  paused: false,
  gone: false,
  ...props,
});
const held = (props: Partial<ServedPlayhead> = {}): ServedPlayhead => ({
  ...report(),
  ageMs: 1000,
  ...props,
});

test("validates reports", () => {
  assert.equal(isPlayheadReport(report()), true);
  assert.equal(isPlayheadReport({ ...report(), tabId: 1 }), false);
  assert.equal(isPlayheadReport({ ...report(), time: -1 }), false);
  assert.equal(isPlayheadReport({ ...report(), time: NaN }), false);
  assert.equal(isPlayheadReport(null), false);
});

test("accepts the first report and any from the same tab", () => {
  assert.equal(acceptsReport(null, report()), true);
  assert.equal(acceptsReport(held(), report({ paused: true })), true);
  assert.equal(acceptsReport(held(), report({ gone: true })), true);
});

test("an idle tab doesn't override a playing one", () => {
  assert.equal(
    acceptsReport(held(), report({ tabId: "b", paused: true })),
    false
  );
});

test("closing another tab doesn't blank the playing one", () => {
  assert.equal(
    acceptsReport(held(), report({ tabId: "b", gone: true })),
    false
  );
});

test("another tab takes over once the held one is paused, gone or stale", () => {
  const b = report({ tabId: "b", paused: true });
  assert.equal(acceptsReport(held({ paused: true }), b), true);
  assert.equal(acceptsReport(held({ gone: true }), b), true);
  assert.equal(acceptsReport(held({ ageMs: 300_001 }), b), true);
  assert.equal(acceptsReport(held(), report({ tabId: "b" })), true);
});

test("no report before the player has loaded (position reads 0)", () => {
  const el = { currentTime: 0, paused: true, readyState: 0 };
  assert.equal(playheadReportFrom(el, "s", "a", false), null);
});

test("reports the player's position once loaded", () => {
  const el = { currentTime: 42, paused: false, readyState: 4 };
  assert.deepEqual(
    playheadReportFrom(el, "s", "a", false),
    report({ time: 42 })
  );
  assert.equal(playheadReportFrom(el, undefined, "a", false), null);
});

test("the host's own player is the position", () => {
  assert.equal(pagePosition(true, true, 42, 99), 42);
});

test("a page without a player follows the host, even on the host machine", () => {
  assert.equal(pagePosition(true, false, 0, 99), 99);
  assert.equal(pagePosition(false, false, 0, 99), 99);
});

test("other devices with a player follow the host, else their own time", () => {
  assert.equal(pagePosition(false, true, 5, 99), 99);
  assert.equal(pagePosition(false, true, 5, null), 5);
});

test("no player and nothing resolved means nothing playing", () => {
  assert.ok(Number.isNaN(pagePosition(false, false, 0, null)));
});

const range = (
  type: PlayoutRange["type"],
  start: number,
  end: number
): PlayoutRange => ({
  type,
  queueItemId: type === "video" ? `v${start}` : null,
  afterQueueItemId: null,
  start,
  end,
  videoOffset: 0,
});

test("time in filler a video follows counts from that video (the host skips it)", () => {
  const ranges = [
    range("video", 0, 100),
    range("filler", 100, 160),
    range("video", 160, 400),
  ];
  assert.equal(skipFillerTime(ranges, 50), 50);
  assert.equal(skipFillerTime(ranges, 110), 170);
  assert.equal(skipFillerTime(ranges, 200), 200);
});

test("filler with no video after it airs as is", () => {
  const ranges = [range("video", 0, 100), range("filler", 100, 160)];
  assert.equal(skipFillerTime(ranges, 110), 110);
});

test("skipping filler never goes past the end of the stream", () => {
  const ranges = [range("filler", 0, 60), range("video", 60, 70)];
  assert.equal(skipFillerTime(ranges, 30), 70);
});

test("consecutive skippable filler runs are all skipped", () => {
  const ranges = [
    range("filler", 0, 20),
    range("video", 20, 25),
    range("filler", 25, 60),
    range("video", 60, 200),
  ];
  // 15 s into the first filler → 15 s past the first video's start → in the
  // second filler, 10 s in → 10 s into the last video.
  assert.equal(skipFillerTime(ranges, 15), 70);
});

test("the clock catches up to a playing host, never moves back", () => {
  const h = {
    sessionId: "s",
    time: 200,
    paused: false,
    gone: false,
    ageMs: 2000,
  };
  assert.equal(syncClockToHost(100, "s", h), 202);
  assert.equal(syncClockToHost(300, "s", h), 300);
  assert.equal(syncClockToHost(100, "s", { ...h, paused: true }), 100);
  assert.equal(syncClockToHost(100, "s", { ...h, gone: true }), 100);
  assert.equal(syncClockToHost(100, "other", h), 100);
  assert.equal(syncClockToHost(100, "s", { ...h, ageMs: 400_000 }), 100);
  assert.equal(syncClockToHost(100, "s", null), 100);
});

test("time outside skippable filler is left alone, even past the listed end", () => {
  const ranges = [range("video", 0, 100)];
  assert.equal(skipFillerTime(ranges, 130), 130);
});

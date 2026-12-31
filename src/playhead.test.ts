import { test } from "node:test";
import assert from "node:assert/strict";
import {
  acceptsReport,
  isHostHostname,
  isPlayheadReport,
  pagePosition,
  playheadReportFrom,
  type PlayheadReport,
  type ServedPlayhead,
  resolveStreamTime,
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

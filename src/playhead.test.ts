import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isHostHostname,
  resolveStreamTime,
  type ReceivedClock,
  type ReceivedPlayhead,
} from "./playhead";

const now = 10_000;
const host = (props: Partial<ReceivedPlayhead> = {}): ReceivedPlayhead => ({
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

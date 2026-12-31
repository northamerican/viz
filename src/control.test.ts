import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanControlCommand } from "./control";

test("keeps well-formed commands, dropping anything extra", () => {
  assert.deepEqual(cleanControlCommand({ action: "play", x: 1 }), {
    action: "play",
  });
  assert.deepEqual(cleanControlCommand({ action: "skip", seconds: -10 }), {
    action: "skip",
    seconds: -10,
  });
  assert.deepEqual(cleanControlCommand({ action: "seek", time: 42 }), {
    action: "seek",
    time: 42,
  });
});

test("rejects unknown actions and bad numbers", () => {
  for (const command of [
    null,
    "play",
    { action: "explode" },
    { action: "skip" },
    { action: "skip", seconds: Infinity },
    { action: "seek", time: -1 },
    { action: "playFrom", time: "5" },
  ])
    assert.equal(cleanControlCommand(command), null, JSON.stringify(command));
});

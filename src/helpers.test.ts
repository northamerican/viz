import { test } from "node:test";
import assert from "node:assert/strict";
import { nowPlayingText } from "./helpers";

test("a track with no artists gets an empty caption, not the filler one", () => {
  assert.deepEqual(nowPlayingText({ name: "viz", artists: [] }, "video"), {
    name: "viz",
    artists: "",
  });
});

test("a track shows its artists", () => {
  assert.deepEqual(
    nowPlayingText({ name: "Chudi", artists: ["A", "B"] }, "video"),
    {
      name: "Chudi",
      artists: "A, B",
    },
  );
});

test("filler shows Standby with the filler caption", () => {
  assert.deepEqual(nowPlayingText(undefined, "filler"), {
    name: "Standby",
    artists: "Filler between videos",
  });
});

test("nothing on", () => {
  assert.equal(nowPlayingText(undefined, undefined), null);
});

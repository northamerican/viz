import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canScrubRow,
  classifyPress,
  touchedWhileScrolling,
} from "./scrubGesture";

test("a mouse press scrubs after a few px sideways, whatever the vertical", () => {
  assert.equal(classifyPress(3, 0, "mouse"), "pending");
  assert.equal(classifyPress(4, 0, "mouse"), "scrub");
  assert.equal(classifyPress(4, 30, "mouse"), "scrub");
  assert.equal(classifyPress(0, 30, "mouse"), "pending");
});

test("a touch stays undecided until it has clearly gone one way", () => {
  assert.equal(classifyPress(0, 0, "touch"), "pending");
  assert.equal(classifyPress(12, 0, "touch"), "pending");
  assert.equal(classifyPress(-19, 5, "touch"), "pending");
});

test("a touch that stays near horizontal for 20px scrubs", () => {
  assert.equal(classifyPress(20, 0, "touch"), "scrub");
  assert.equal(classifyPress(-24, 5, "touch"), "scrub");
});

test("a little vertical movement makes a touch a scroll", () => {
  assert.equal(classifyPress(0, 6, "touch"), "scroll");
  assert.equal(classifyPress(2, -6, "touch"), "scroll");
  // Mostly sideways, but it drifted vertically first: still a scroll.
  assert.equal(classifyPress(15, 6, "touch"), "scroll");
  assert.equal(classifyPress(40, 10, "touch"), "scroll");
});

test("pen presses follow the touch rules", () => {
  assert.equal(classifyPress(12, 0, "pen"), "pending");
  assert.equal(classifyPress(0, 6, "pen"), "scroll");
});

test("a touch just after the list scrolled only stops the scroll", () => {
  assert.equal(touchedWhileScrolling("touch", 1000, 900), true);
  assert.equal(touchedWhileScrolling("touch", 1000, 700), false);
  assert.equal(touchedWhileScrolling("touch", 1000, -Infinity), false);
});

test("a mouse click right after a wheel scroll still counts", () => {
  assert.equal(touchedWhileScrolling("mouse", 1000, 990), false);
});

test("a mouse can scrub any row", () => {
  assert.equal(canScrubRow("mouse", true), true);
  assert.equal(canScrubRow("mouse", false), true);
});

test("touch and pen can only scrub the playing row", () => {
  assert.equal(canScrubRow("touch", true), true);
  assert.equal(canScrubRow("touch", false), false);
  assert.equal(canScrubRow("pen", false), false);
});

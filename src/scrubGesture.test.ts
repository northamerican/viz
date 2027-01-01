import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyPress, touchedWhileScrolling } from "./scrubGesture";

test("a mouse press scrubs after a few px sideways, whatever the vertical", () => {
  assert.equal(classifyPress(3, 0, "mouse"), "pending");
  assert.equal(classifyPress(4, 0, "mouse"), "scrub");
  assert.equal(classifyPress(4, 30, "mouse"), "scrub");
  assert.equal(classifyPress(0, 30, "mouse"), "pending");
});

test("a touch stays undecided until it has moved far enough", () => {
  assert.equal(classifyPress(0, 0, "touch"), "pending");
  assert.equal(classifyPress(6, 0, "touch"), "pending");
  assert.equal(classifyPress(-6, 5, "touch"), "pending");
});

test("a mostly sideways touch scrubs", () => {
  assert.equal(classifyPress(12, 0, "touch"), "scrub");
  assert.equal(classifyPress(-12, 5, "touch"), "scrub");
});

test("a vertical or diagonal touch is a scroll, not a scrub", () => {
  assert.equal(classifyPress(0, 12, "touch"), "scroll");
  assert.equal(classifyPress(5, -12, "touch"), "scroll");
  assert.equal(classifyPress(10, 10, "touch"), "scroll");
  // Sideways must clearly win: 2:1 isn't enough.
  assert.equal(classifyPress(12, 6, "touch"), "scroll");
});

test("pen presses follow the touch rules", () => {
  assert.equal(classifyPress(6, 0, "pen"), "pending");
  assert.equal(classifyPress(0, 12, "pen"), "scroll");
});

test("a touch just after the list scrolled only stops the scroll", () => {
  assert.equal(touchedWhileScrolling("touch", 1000, 900), true);
  assert.equal(touchedWhileScrolling("touch", 1000, 700), false);
  assert.equal(touchedWhileScrolling("touch", 1000, -Infinity), false);
});

test("a mouse click right after a wheel scroll still counts", () => {
  assert.equal(touchedWhileScrolling("mouse", 1000, 990), false);
});

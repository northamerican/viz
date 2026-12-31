import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSearchResults, searchTarget } from "./videoSearch.ts";

const entry = (over: Record<string, unknown> = {}) => ({
  id: "FGBhQbmPwH8",
  title: "Daft Punk - One More Time (Official Video)",
  channel: "Daft Punk",
  uploader: "Daft Punk",
  duration: 322,
  live_status: null as string | null,
  ...over,
});

test("keeps a normal video, with a thumbnail built from its id", () => {
  assert.deepEqual(parseSearchResults({ entries: [entry()] }), [
    {
      id: "FGBhQbmPwH8",
      title: "Daft Punk - One More Time (Official Video)",
      channel: "Daft Punk",
      duration: 322,
      thumbnail: "https://i.ytimg.com/vi/FGBhQbmPwH8/mqdefault.jpg",
    },
  ]);
});

test("drops live streams, premieres and videos with no length", () => {
  const entries = [
    entry({ id: "aaaaaaaaaaa", live_status: "is_live", duration: null }),
    entry({ id: "bbbbbbbbbbb", live_status: "is_upcoming" }),
    entry({ id: "ccccccccccc", duration: null }),
    entry({ id: "ddddddddddd", duration: 0 }),
  ];
  assert.deepEqual(parseSearchResults({ entries }), []);
});

test("drops entries whose id isn't a video id", () => {
  const entries = [entry({ id: "UCshortchan" + "nel" }), entry({ id: 5 })];
  assert.deepEqual(parseSearchResults({ entries }), []);
});

test("caps the results at the limit", () => {
  const entries = Array.from({ length: 10 }, (_, i) =>
    entry({ id: `vid${String(i).padStart(8, "0")}` })
  );
  assert.equal(parseSearchResults({ entries }).length, 8);
  assert.equal(parseSearchResults({ entries }, 3).length, 3);
});

test("malformed output gives no results", () => {
  assert.deepEqual(parseSearchResults(null), []);
  assert.deepEqual(parseSearchResults({}), []);
  assert.deepEqual(parseSearchResults({ entries: "x" }), []);
  assert.deepEqual(parseSearchResults({ entries: [null, 3] }), []);
});

test("a missing channel falls back to the uploader, then to nothing", () => {
  const [a, b] = parseSearchResults({
    entries: [
      entry({ channel: undefined, uploader: "Up" }),
      entry({ id: "eeeeeeeeeee", channel: undefined, uploader: undefined }),
    ],
  });
  assert.equal(a.channel, "Up");
  assert.equal(b.channel, "");
});

test("searchTarget trims the words and refuses blank ones", () => {
  assert.equal(searchTarget("   "), null);
  assert.equal(searchTarget(""), null);
  assert.equal(searchTarget(" a b "), "ytsearch8:a b");
});

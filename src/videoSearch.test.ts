import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseSearchResults,
  previewEmbedUrls,
  searchResultLimit,
  searchTarget,
} from "./videoSearch.ts";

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
  assert.equal(parseSearchResults({ entries }, { limit: 3 }).length, 3);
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
  assert.equal(searchTarget(" a b "), "ytsearch20:a b");
});

// Real results for "golden brown" (Dec 2026), in YouTube's order, trimmed.
let n = 0;
const result = (
  title: string,
  channel: string,
  duration: number,
  view_count: number,
  channel_is_verified: boolean | null = null
) =>
  entry({
    id: `gb${String(n++).padStart(9, "0")}`,
    title,
    channel,
    duration,
    view_count,
    channel_is_verified,
  });
const goldenBrown = [
  result(
    "The Stranglers - Golden Brown (Official Lyric Video)",
    "Classic Rockers",
    211,
    16404960
  ),
  result(
    "Golden Brown - The Stranglers (slowed + reverb)",
    "etherealnightcore",
    259,
    55047174
  ),
  result(
    "🎵  𝙂𝙤𝙡𝙙𝙚𝙣 𝘽𝙧𝙤𝙬𝙣 - 𝙏𝙝𝙚 𝙎𝙩𝙧𝙖𝙣𝙜𝙡𝙚𝙧𝙨 | 𝙊𝙣𝙚 𝙃𝙊𝙐𝙍 | 𝘽𝙚𝙨𝙩 𝙥𝙖𝙧𝙩 𝙡𝙤𝙤𝙥𝙚𝙙 (𝙨𝙡𝙤𝙬𝙚𝙙 + 𝙧𝙚𝙫𝙚𝙧𝙗)",
    "Mr.Elliot",
    3625,
    739932
  ),
  result(
    "The Stranglers - Golden Brown (Lyrics)",
    "Vibe Music",
    207,
    308256,
    true
  ),
  result(
    "Golden Brown - The Stranglers (Karaoke Songs With Lyrics - Original Key)",
    "Musisi Karaoke",
    246,
    184837,
    true
  ),
  result(
    "The Stranglers - Golden Brown - Late Beginner / Easy Piano Tutorial - For 2 Hands",
    "Key by Key",
    259,
    704878
  ),
  result(
    "Golden Brown by The Stranglers Guitar Tutorial - Guitar Lessons with Stuart!",
    "Marin Music Center",
    1755,
    79816,
    true
  ),
  result(
    "Why Golden Brown was the most unlikely hit of the 80s",
    "David Bennett",
    705,
    409687,
    true
  ),
  result(
    "The Stranglers - Golden Brown",
    "stranglersofficial",
    207,
    40472289,
    true
  ),
  result("Dave Brubeck - Golden Brown", "Laurence Mason", 140, 17640498),
];
const titles = (query: string, limit = searchResultLimit) =>
  parseSearchResults({ entries: goldenBrown }, { query, limit }).map(
    (r) => r.title
  );

test("the official video rises above lyric videos, edits and tutorials", () => {
  assert.equal(titles("golden brown")[0], "The Stranglers - Golden Brown");
});

test("lyric videos, edits, karaoke, tutorials and long videos sink", () => {
  const top3 = titles("golden brown", 3);
  assert.equal(top3[0], "The Stranglers - Golden Brown");
  assert.ok(!top3.some((t) => /slowed|karaoke|tutorial/i.test(t)), `${top3}`);
  const last = titles("golden brown", goldenBrown.length).slice(-3);
  // The one-hour loop (fancy letters and all) and the 29-minute lesson.
  assert.ok(last.some((t) => t.includes("𝙊𝙣𝙚 𝙃𝙊𝙐𝙍")));
  assert.ok(last.some((t) => t.includes("Guitar Lessons")));
});

test("words the search itself asks for are not held against a result", () => {
  assert.match(titles("golden brown lyrics")[0], /Lyric/);
  const at = (query: string) =>
    titles(query, goldenBrown.length).findIndex((t) =>
      t.includes("Piano Tutorial")
    );
  assert.ok(at("golden brown piano tutorial") < at("golden brown"));
});

test("with nothing to tell them apart, YouTube's order stands", () => {
  const plain = ["aaaaaaaaaaa", "bbbbbbbbbbb", "ccccccccccc"].map((id, i) =>
    entry({ id, title: `Song ${i}`, channel: `Band ${i}`, duration: 200 })
  );
  assert.deepEqual(
    parseSearchResults({ entries: plain }, { query: "song" }).map((r) => r.id),
    ["aaaaaaaaaaa", "bbbbbbbbbbb", "ccccccccccc"]
  );
});

test("results carry no ranking details", () => {
  assert.deepEqual(
    Object.keys(parseSearchResults({ entries: goldenBrown })[0]).sort(),
    ["channel", "duration", "id", "thumbnail", "title"]
  );
});

test("previews embed from the page's own address when it's a hostname", () => {
  assert.deepEqual(
    previewEmbedUrls("http://localhost:1989/", "puter.local", "FGBhQbmPwH8"),
    ["http://localhost:1989/embed.html?v=FGBhQbmPwH8"]
  );
  assert.deepEqual(
    previewEmbedUrls("http://puter.local:1989/guest", null, "FGBhQbmPwH8"),
    ["http://puter.local:1989/embed.html?v=FGBhQbmPwH8"]
  );
});

test("from a LAN IP, previews try the .local name, then sslip.io", () => {
  assert.deepEqual(
    previewEmbedUrls(
      "http://192.168.68.112:1989/",
      "puter.local",
      "abcdefghijk"
    ),
    [
      "http://puter.local:1989/embed.html?v=abcdefghijk",
      "http://192-168-68-112.sslip.io:1989/embed.html?v=abcdefghijk",
    ]
  );
  assert.deepEqual(previewEmbedUrls("http://10.0.0.5/", null, "abcdefghijk"), [
    "http://10-0-0-5.sslip.io/embed.html?v=abcdefghijk",
  ]);
});

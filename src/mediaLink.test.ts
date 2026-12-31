import { test } from "node:test";
import assert from "node:assert/strict";
import {
  linkQueueItem,
  linkVideoError,
  mediaLinkUrl,
  parseMediaLink,
} from "./mediaLink";

const yt = (id: string) => ({ player: "youtube", id });
const sp = (id: string) => ({ player: "spotify", id });
const V = "dQw4w9WgXcQ";
const T = "4uLU6hMCjMI75M1A2tKUQC";

test("youtube watch links, with extra params", () => {
  for (const url of [
    `https://www.youtube.com/watch?v=${V}`,
    `https://youtube.com/watch?v=${V}&list=PL123&t=30`,
    `http://m.youtube.com/watch?feature=share&v=${V}`,
    `https://music.youtube.com/watch?v=${V}&si=abc`,
    `www.youtube.com/watch?v=${V}`,
  ])
    assert.deepEqual(parseMediaLink(url), yt(V), url);
});

test("youtube short forms", () => {
  for (const url of [
    `https://youtu.be/${V}`,
    `https://youtu.be/${V}?si=xyz&t=5`,
    `https://www.youtube.com/shorts/${V}`,
    `https://www.youtube.com/embed/${V}`,
    `https://www.youtube.com/live/${V}`,
  ])
    assert.deepEqual(parseMediaLink(url), yt(V), url);
});

test("spotify track links", () => {
  for (const url of [
    `https://open.spotify.com/track/${T}`,
    `https://open.spotify.com/intl-de/track/${T}?si=abc`,
    `spotify:track:${T}`,
  ])
    assert.deepEqual(parseMediaLink(url), sp(T), url);
});

test("trims surrounding whitespace", () => {
  assert.deepEqual(parseMediaLink(`  https://youtu.be/${V}\n`), yt(V));
});

test("rejects links that aren't a single video or track", () => {
  for (const text of [
    `https://open.spotify.com/album/${T}`,
    `https://open.spotify.com/playlist/${T}`,
    `spotify:artist:${T}`,
    "https://www.youtube.com/playlist?list=PL123",
    "https://www.youtube.com/@somechannel",
    "https://www.youtube.com/watch?v=short",
    `https://vimeo.com/${V}`,
    `https://evil.com/watch?v=${V}`,
    "hello",
    "",
  ])
    assert.equal(parseMediaLink(text), null, text);
});

test("canonical urls", () => {
  assert.equal(
    mediaLinkUrl({ player: "youtube", id: V }),
    `https://www.youtube.com/watch?v=${V}`
  );
  assert.equal(
    mediaLinkUrl({ player: "spotify", id: T }),
    `https://open.spotify.com/track/${T}`
  );
});

test("a youtube link becomes a track item with its video id", () => {
  const link = { player: "youtube", id: V } as const;
  assert.deepEqual(
    linkQueueItem(link, { name: "Song", artists: ["Channel"] }, 123),
    {
      track: {
        id: V,
        artists: ["Channel"],
        name: "Song",
        player: "youtube",
        playerUrl: `https://www.youtube.com/watch?v=${V}`,
        videoId: V,
        addedAt: 123,
      },
      videoId: null,
      removed: false,
      playlistId: null,
      type: "track",
      accountId: null,
    }
  );
});

test("a spotify link becomes a track item the downloader searches for", () => {
  const link = { player: "spotify", id: T } as const;
  const item = linkQueueItem(link, { name: "Song", artists: ["A"] }, 1);
  assert.equal(item.track.videoId, undefined);
  assert.equal(item.track.player, "spotify");
  assert.equal(item.track.playerUrl, `https://open.spotify.com/track/${T}`);
});

test("finds the link inside pasted share text", () => {
  assert.deepEqual(parseMediaLink(`Song title https://youtu.be/${V}`), yt(V));
  assert.deepEqual(
    parseMediaLink(`Listen: https://open.spotify.com/track/${T}?si=x !`),
    sp(T)
  );
  assert.deepEqual(parseMediaLink(`try spotify:track:${T} now`), sp(T));
});

test("embed links", () => {
  assert.deepEqual(
    parseMediaLink(`https://www.youtube-nocookie.com/embed/${V}`),
    yt(V)
  );
  assert.deepEqual(
    parseMediaLink(`https://open.spotify.com/embed/track/${T}`),
    sp(T)
  );
});

test("live streams and premieres can't be added", () => {
  assert.equal(linkVideoError("none"), null);
  assert.equal(
    linkVideoError("live"),
    "Live streams and premieres can't be added"
  );
  assert.equal(
    linkVideoError("upcoming"),
    "Live streams and premieres can't be added"
  );
});

import { test } from "node:test";
import assert from "node:assert/strict";
import type { Queue, QueueItem, QueuePlaylistReference } from "Viz";
import { duplicateQueue, nextQueueName } from "./queueActions";

test("nextQueueName uses the lowest free number", () => {
  assert.equal(nextQueueName([]), "Queue 1");
  assert.equal(nextQueueName(["Queue 1", "Queue 3"]), "Queue 2");
  assert.equal(nextQueueName(["Happy New Year 2027 🎉"]), "Queue 1");
});

test("duplicateQueue copies live items under new ids, inactive and unplayed", () => {
  const playlist = { id: "p" } as QueuePlaylistReference;
  const queue = {
    id: "q",
    name: "Party",
    active: true,
    startTime: 1,
    playhead: { queueItemId: "a", videoId: "va", time: 5 },
    playlists: [playlist],
    items: [
      { id: "a", videoId: "va", addedBy: "g" },
      { id: "b", videoId: "vb", removed: true },
    ],
  } as unknown as Queue;

  let n = 0;
  const copy = duplicateQueue(queue, () => `id-${++n}`);

  assert.equal(copy.name, "Party copy");
  assert.equal(copy.active, false);
  assert.equal(copy.playhead, null);
  assert.notEqual(copy.id, "q");
  assert.equal(copy.items.length, 1);
  const [item] = copy.items as QueueItem[];
  assert.notEqual(item.id, "a");
  assert.equal(item.videoId, "va");
  assert.equal("addedBy" in item, false);
  assert.deepEqual(copy.playlists, queue.playlists);
  assert.notEqual(copy.playlists, queue.playlists);
  assert.notEqual(copy.playlists[0], playlist);
  // The original is untouched.
  assert.equal(queue.items[0].id, "a");
  assert.equal(queue.items[0].addedBy, "g");
});

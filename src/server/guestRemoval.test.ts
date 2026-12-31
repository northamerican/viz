import { test } from "node:test";
import assert from "node:assert/strict";
import type { PlayoutSession, Queue, QueueItem } from "Viz";
import { guestRemovalError } from "./guestRemoval";

const item = (id: string, props: Partial<QueueItem> = {}): QueueItem =>
  ({ id, type: "track", removed: false, addedBy: "me", ...props }) as QueueItem;

const queue = (items: QueueItem[]): Queue =>
  ({ id: "q", items, playlists: [] }) as unknown as Queue;

const session = (props: Partial<PlayoutSession> = {}): PlayoutSession =>
  ({
    id: "s",
    queueId: "q",
    entries: [],
    cursorQueueItemId: null,
    ...props,
  }) as PlayoutSession;

const entry = (queueItemId: string) =>
  ({ type: "video", queueItemId }) as PlayoutSession["entries"][number];

test("a guest may remove their own song that hasn't started", () => {
  const items = [item("a"), item("b"), item("c")];
  const s = session({ entries: [entry("a")], cursorQueueItemId: "a" });
  assert.equal(guestRemovalError(queue(items), "c", "me", s), null);
});

test("someone else's song, or one added on the host, can't be removed", () => {
  const items = [
    item("a", { addedBy: "you" }),
    item("b", { addedBy: undefined }),
  ];
  const q = queue(items);
  assert.match(guestRemovalError(q, "a", "me", session()), /added/);
  assert.match(guestRemovalError(q, "b", "me", session()), /added/);
});

test("an empty or missing token never matches", () => {
  const q = queue([item("a", { addedBy: undefined })]);
  assert.match(guestRemovalError(q, "a", "", session()), /added/);
  assert.match(guestRemovalError(q, "a", undefined, session()), /added/);
});

test("a song that's on, or has aired, can't be removed", () => {
  const items = [item("a"), item("b"), item("c")];
  const q = queue(items);
  const s = session({
    entries: [entry("a"), entry("b")],
    cursorQueueItemId: "b",
  });
  assert.match(guestRemovalError(q, "a", "me", s), /already/);
  assert.match(guestRemovalError(q, "b", "me", s), /already/);
});

test("items at or before the cursor count as aired (earlier stream)", () => {
  const items = [item("a"), item("b"), item("c")];
  const s = session({ cursorQueueItemId: "b" });
  assert.match(guestRemovalError(queue(items), "a", "me", s), /already/);
  assert.match(guestRemovalError(queue(items), "b", "me", s), /already/);
  assert.equal(guestRemovalError(queue(items), "c", "me", s), null);
});

test("the cursor only counts for the queue the stream is playing", () => {
  const items = [item("a"), item("b")];
  const s = session({ queueId: "other", cursorQueueItemId: "b" });
  assert.equal(guestRemovalError(queue(items), "a", "me", s), null);
});

test("missing or already removed songs", () => {
  const q = queue([item("a", { removed: true })]);
  assert.match(
    guestRemovalError(q, "a", "me", session()),
    /isn't in the queue/
  );
  assert.match(
    guestRemovalError(q, "zzz", "me", session()),
    /isn't in the queue/
  );
  assert.match(
    guestRemovalError(undefined, "a", "me", session()),
    /isn't in the queue/
  );
});

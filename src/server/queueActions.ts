import type { Queue } from "Viz";

/** "Queue N" with the lowest N >= 1 not already used. */
export function nextQueueName(names: string[]): string {
  let n = 1;
  while (names.includes(`Queue ${n}`)) n++;
  return `Queue ${n}`;
}

/**
 * A copy of `queue` that can be played on its own: inactive, no saved
 * playhead, live items only (new ids, no `addedBy`), playlists deep-copied.
 * Db-free on purpose: ids are passed in.
 */
export function duplicateQueue(queue: Queue, newId: () => string): Queue {
  return {
    id: newId(),
    name: `${queue.name} copy`,
    active: false,
    startTime: Date.now(),
    playhead: null,
    playlists: structuredClone(queue.playlists),
    items: queue.items
      .filter(({ removed }) => !removed)
      .map((item) => {
        const copy = { ...structuredClone(item), id: newId() };
        delete copy.addedBy;
        return copy;
      }),
  };
}

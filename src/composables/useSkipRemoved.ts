import { computed, watch } from "vue";
import { store } from "../store";
import { removedSkipTarget } from "../queuePoint";
import { usePlayback } from "./usePlayback";
import { useJump } from "./useJump";

/** A skip that hasn't visibly worked after this long may be tried again. */
const retryAfterMs = 5000;

/**
 * Host page only: a deleted song that is still in the live stream (crossed
 * off in the queue) never plays. When the playhead is about to reach it, or
 * it's deleted while playing, skip to the next listed song, or to the next
 * airable one in a new session when the stream lists no more.
 */
export function useSkipRemoved() {
  const { currentVideoTime, activeQueue } = usePlayback();
  const { jumping, jumpTo } = useJump();

  // Changes when a song is deleted, so deleting the playing one skips at once
  // even though the playhead hasn't moved.
  const removedKey = computed(() =>
    (activeQueue.value?.items ?? [])
      .filter(({ removed }) => removed)
      .map(({ id }) => id)
      .join()
  );

  // The skip already issued, so the time updates that arrive before it lands
  // don't issue it again.
  let pending: { key: string; at: number } | null = null;

  const skipIfRemoved = () => {
    const queue = activeQueue.value;
    const ranges = store.playout?.ranges;
    const time = currentVideoTime.value;
    if (!queue || !ranges || !removedKey.value) {
      pending = null;
      return;
    }
    const range = ranges.find(({ start, end }) => time >= start && time < end);
    const target = range
      ? removedSkipTarget(ranges, queue.items, { range, time })
      : null;
    if (!target) {
      // Past the removed song: a later one may be skipped again.
      pending = null;
      return;
    }
    if (jumping.value) return;

    const key =
      target.kind === "stream"
        ? `stream:${target.time}`
        : `item:${target.point.queueItemId}`;
    if (pending?.key === key && Date.now() - pending.at < retryAfterMs) return;
    pending = { key, at: Date.now() };

    if (target.kind === "stream") {
      if (store.videoEl) store.videoEl.currentTime = target.time;
    } else {
      jumpTo({ queueId: queue.id, ...target.point });
    }
  };

  watch([currentVideoTime, removedKey, () => store.playout], skipIfRemoved);
}

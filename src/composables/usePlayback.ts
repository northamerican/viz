import { ref, computed, watch, onScopeDispose } from "vue";
import { store } from "../store";

const timeEvents = ["loadeddata", "timeupdate", "durationchange", "progress"];

export function usePlayback() {
  const currentVideoTime = ref(0);
  const seekableEnd = ref(0);
  const isPlaying = ref(false);

  const handlePause = () => {
    isPlaying.value = false;
  };

  const handlePlay = () => {
    isPlaying.value = true;
  };

  const handleTimeUpdate = () => {
    if (store.videoEl) {
      currentVideoTime.value = store.videoEl.currentTime;
      const { seekable } = store.videoEl;
      seekableEnd.value = seekable.length
        ? seekable.end(seekable.length - 1)
        : 0;
    }
  };

  const playPause = () => {
    if (isPlaying.value) {
      store.videoEl.pause();
    } else {
      store.videoEl.play();
    }
  };

  // Take the element rather than reading store.videoEl: when it changes, the
  // store already holds the new one, and the old one still needs cleaning up.
  const setupListeners = (el: HTMLMediaElement) => {
    el.addEventListener("pause", handlePause);
    el.addEventListener("play", handlePlay);

    timeEvents.forEach((eventType) => {
      el.addEventListener(eventType, handleTimeUpdate);
    });
    // Components mounted mid-playback (or while paused) start in sync.
    isPlaying.value = !el.paused;
    handleTimeUpdate();
  };

  const cleanupListeners = (el: HTMLMediaElement) => {
    el.removeEventListener("pause", handlePause);
    el.removeEventListener("play", handlePlay);

    timeEvents.forEach((eventType) => {
      el.removeEventListener(eventType, handleTimeUpdate);
    });
  };

  const activeQueue = computed(() =>
    store.queues.find((queue) => queue.active)
  );

  /** End of what the stream lists so far (released up to ~45 s ahead). */
  const listedEnd = computed(() => store.playout?.ranges.at(-1)?.end ?? 0);

  /**
   * Ready video the server hasn't released into the stream yet: the rest of
   * the item airing last, plus every item after it that has video (items
   * still encoding count what's encoded so far; undownloaded ones count 0).
   */
  const unreleasedDuration = computed(() => {
    const queue = activeQueue.value;
    const playout = store.playout;
    if (!queue || !playout || playout.offAir) return 0;

    const releasedByItem = new Map<string, number>();
    for (const range of playout.ranges) {
      if (range.type !== "video" || !range.queueItemId) continue;
      const released = releasedByItem.get(range.queueItemId) ?? 0;
      releasedByItem.set(range.queueItemId, released + range.end - range.start);
    }
    const lastVideo = playout.ranges.findLast(({ type }) => type === "video");
    const cursorIndex = lastVideo
      ? queue.items.findIndex(({ id }) => id === lastVideo.queueItemId)
      : -1;

    return queue.items
      .slice(Math.max(cursorIndex, 0))
      .filter(({ error, video }) => video && !error && !video.error)
      .reduce((total, { id, video }) => {
        const released = releasedByItem.get(id) ?? 0;
        return total + Math.max(0, video.duration - released);
      }, 0);
  });

  // Released + still to be released. The player can only seek up to
  // seekableEnd (Safari also holds back the last ~3 target durations).
  const totalDuration = computed(() =>
    Math.round(
      Math.max(seekableEnd.value, listedEnd.value + unreleasedDuration.value)
    )
  );

  /** The stream range (video or filler) under the playhead. */
  const currentRange = computed(() =>
    store.playout?.ranges.find(
      ({ start, end }) =>
        currentVideoTime.value >= start && currentVideoTime.value < end
    )
  );

  const currentQueueItem = computed(() => {
    const queueItemId = currentRange.value?.queueItemId;
    if (!activeQueue.value || !queueItemId) return null;
    return activeQueue.value.items.find(({ id }) => id === queueItemId);
  });

  watch(
    () => store.videoEl,
    (newVideoEl, oldVideoEl) => {
      if (oldVideoEl) cleanupListeners(oldVideoEl);
      if (newVideoEl) setupListeners(newVideoEl);
    },
    { immediate: true }
  );
  // The video element outlives the components using this; stop updating
  // their state once they unmount.
  onScopeDispose(() => {
    if (store.videoEl) cleanupListeners(store.videoEl);
  });

  return {
    currentVideoTime,
    isPlaying,
    activeQueue,
    totalDuration,
    seekableEnd,
    currentRange,
    currentQueueItem,
    playPause,
  };
}

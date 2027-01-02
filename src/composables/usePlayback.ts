import { ref, computed, watch, onScopeDispose } from "vue";
import { store } from "../store";
import {
  isHostHostname,
  pagePosition,
  resolveStreamTime,
  skipFillerTime,
} from "../playhead";
import {
  barPoint,
  encodedDuration,
  isAirable,
  nextPoint,
  previousPoint,
  type ItemPoint,
} from "../queuePoint";
import { isRemote, sendControl, toggleTv, tvShowsPlaying } from "../tvControl";
import { useJump } from "./useJump";

const timeEvents = ["loadeddata", "timeupdate", "durationchange", "progress"];

/**
 * The player's state and controls. On a remote (any device but the host
 * machine) there's no player: state is the TV's, as the host page reports
 * it, and controls are sent to the host page to carry out.
 */
export function usePlayback() {
  const { jumpTo } = useJump();
  const ownTime = ref(0);
  const ownSeekableEnd = ref(0);
  const ownPlaying = ref(false);
  // Other pages show what's on the TV: the host's playhead (or the channel
  // clock), not their own player, which joins at the live edge (or sits at 0
  // on iOS until played). Pages with no player (guest page) always do.
  const isHost = isHostHostname(location.hostname);
  const now = ref(Date.now());
  const nowTimer = setInterval(() => (now.value = Date.now()), 1000);
  // Extrapolated time skips filler the way the host does, so it doesn't fall
  // behind the TV by each skipped filler run.
  const resolvedTime = () => {
    const time = resolveStreamTime(
      store.playout?.sessionId ?? null,
      store.hostPlayhead,
      store.clock,
      now.value
    );
    return time === null
      ? null
      : skipFillerTime(store.playout?.ranges ?? [], time);
  };
  const positionTime = computed(() =>
    pagePosition(
      isHost,
      !!store.videoEl,
      ownTime.value,
      isHost && store.videoEl ? null : resolvedTime()
    )
  );

  /** The player's time, or on a remote what's on the TV (0 if nothing). */
  const currentVideoTime = computed(() => {
    if (!isRemote) return ownTime.value;
    return Number.isNaN(positionTime.value) ? 0 : positionTime.value;
  });
  /** How far the player can seek; on a remote, the host clamps to its own. */
  const seekableEnd = computed(() =>
    isRemote ? listedEnd.value : ownSeekableEnd.value
  );
  const isPlaying = computed(() =>
    isRemote ? tvShowsPlaying.value : ownPlaying.value
  );

  const handlePause = () => {
    ownPlaying.value = false;
  };

  const handlePlay = () => {
    ownPlaying.value = true;
  };

  const handleTimeUpdate = () => {
    if (store.videoEl) {
      ownTime.value = store.videoEl.currentTime;
      const { seekable } = store.videoEl;
      ownSeekableEnd.value = seekable.length
        ? seekable.end(seekable.length - 1)
        : 0;
    }
  };

  const playPause = () => {
    if (isRemote) {
      toggleTv();
    } else if (isPlaying.value) {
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
    ownPlaying.value = !el.paused;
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
      // A mid-song start skipped the first videoOffset seconds: not unreleased.
      const released =
        releasedByItem.get(range.queueItemId) ?? range.videoOffset;
      releasedByItem.set(range.queueItemId, released + range.end - range.start);
    }
    const lastVideo = playout.ranges.findLast(({ type }) => type === "video");
    const cursorIndex = lastVideo
      ? queue.items.findIndex(({ id }) => id === lastVideo.queueItemId)
      : -1;

    return queue.items
      .slice(Math.max(cursorIndex, 0))
      .filter(isAirable)
      .reduce((total, { id, video }) => {
        const released = releasedByItem.get(id) ?? 0;
        return total + Math.max(0, encodedDuration(video) - released);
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
        positionTime.value >= start && positionTime.value < end
    )
  );

  const currentQueueItem = computed(() => {
    const queueItemId = currentRange.value?.queueItemId;
    if (!activeQueue.value || !queueItemId) return null;
    return activeQueue.value.items.find(({ id }) => id === queueItemId);
  });

  /** Seek within what the player can reach (Safari holds back the live edge). */
  const seekStream = (time: number) => {
    if (isRemote) {
      sendControl({ action: "seek", time });
      return;
    }
    const el = store.videoEl;
    if (!el) return;
    const start = el.seekable.length ? el.seekable.start(0) : 0;
    // currentTime, not fastSeek: a keyframe snap could land short of a track
    // start (in the previous item) or undo a short skip.
    el.currentTime = Math.max(start, Math.min(time, seekableEnd.value));
  };

  const skipBy = (seconds: number) =>
    isRemote
      ? void sendControl({ action: "skip", seconds })
      : seekStream(currentVideoTime.value + seconds);

  /**
   * Next and Previous targets, from the current song: the one under the
   * playhead, or from Standby the one just before it (Previous restarts it)
   * and the one after it (Next).
   */
  const transportPoints = computed<{
    next: ItemPoint | null;
    previous: ItemPoint | null;
  }>(() => {
    const queue = activeQueue.value;
    const ranges = store.playout?.ranges;
    if (!queue || !ranges) return { next: null, previous: null };
    const { items } = queue;
    const time = currentVideoTime.value;
    const range = ranges.find(({ start, end }) => time >= start && time < end);
    if (range && (range.type !== "video" || !range.queueItemId)) {
      const after = barPoint(ranges, items, time);
      const before = range.afterQueueItemId ?? items.find(isAirable)?.id;
      return {
        next: after && { queueItemId: after.queueItemId, time: 0 },
        previous: before ? { queueItemId: before, time: 0 } : null,
      };
    }
    const current = barPoint(ranges, items, time);
    return {
      next: current && nextPoint(items, current.queueItemId),
      previous: previousPoint(items, current),
    };
  });
  const canNext = computed(() => !!transportPoints.value.next);
  const canPrevious = computed(() => !!transportPoints.value.previous);

  const jumpToPoint = (point: ItemPoint | null) => {
    const queueId = activeQueue.value?.id;
    if (point && queueId) jumpTo({ queueId, ...point });
  };

  const nextTrack = () => {
    if (isRemote) void sendControl({ action: "next" });
    else jumpToPoint(transportPoints.value.next);
  };

  // Like a music player: restart the current track, or go to the previous
  // one when already near its start.
  const previousTrack = () => {
    if (isRemote) void sendControl({ action: "previous" });
    else jumpToPoint(transportPoints.value.previous);
  };

  /** Where the bar's `time` lands in the queue (null: nothing can air). */
  const barTarget = (time: number) =>
    activeQueue.value
      ? barPoint(store.playout?.ranges ?? [], activeQueue.value.items, time)
      : null;

  /** Jump to a point on the bar: instant within the stream, else a new one. */
  const seekBar = (time: number) => jumpToPoint(barTarget(time));

  /** Show the frame at a bar time in the preview player; the TV is untouched. */
  const previewBar = (time: number) => {
    const point = barTarget(time);
    const queueId = activeQueue.value?.id;
    store.previewPoint = point && queueId ? { queueId, ...point } : null;
  };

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
    clearInterval(nowTimer);
    if (store.videoEl) cleanupListeners(store.videoEl);
  });

  return {
    currentVideoTime,
    positionTime,
    isPlaying,
    activeQueue,
    totalDuration,
    seekableEnd,
    currentRange,
    currentQueueItem,
    playPause,
    seekStream,
    skipBy,
    nextTrack,
    previousTrack,
    canNext,
    canPrevious,
    seekBar,
    previewBar,
  };
}

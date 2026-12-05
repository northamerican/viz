import { onUnmounted, watch } from "vue";
import type { PlayoutRange } from "Viz";
import { store } from "../store";

const seekableEnd = (el: HTMLMediaElement) =>
  el.seekable.length ? el.seekable.end(el.seekable.length - 1) : 0;

// Land just inside the next video so rounding between EXTINF and real media
// durations can't leave the playhead on the filler's last frame.
const skipEpsilon = 0.25;
// Jump this long before the filler starts, so none of it reaches the screen
// (the seek itself takes a moment, during which the last frame stays up).
const jumpLead = 0.1;
// Once the filler is this close, arm a timer for the jump.
const armWithin = 1;
// No progress for this long while trying to play → treat the player as stuck.
const stuckAfterMs = 30000;

/**
 * The filler at or right after time t that a later video makes skippable:
 * when it starts, and where to jump.
 */
const upcomingFillerSkip = (ranges: PlayoutRange[], t: number) => {
  const index = ranges.findIndex(({ start, end }) => t >= start && t < end);
  if (index < 0) return null;
  const fillerIndex =
    ranges[index].type === "filler"
      ? index
      : ranges[index + 1]?.type === "filler"
        ? index + 1
        : -1;
  if (fillerIndex < 0) return null;
  const nextVideo = ranges
    .slice(fillerIndex + 1)
    .find(({ type }) => type === "video");
  if (!nextVideo) return null;
  return {
    fillerStart: ranges[fillerIndex].start,
    target: nextVideo.start + skipEpsilon,
  };
};

/**
 * Keeps the stream watchable without a page refresh:
 * - skips filler once a real video follows it in the stream, jumping just
 *   before the filler starts so it isn't seen between two videos;
 * - reloads the player and resumes position if Safari gives up on the stream
 *   (error, or stuck waiting), e.g. after a long idle in a background tab.
 * Call once (App.vue).
 */
export function useStreamGuards() {
  let lastGoodTime = 0;
  let lastProgressAt = Date.now();
  let lastSkipTarget = -1;
  let lastSkipAt = 0;
  let skipTimer: ReturnType<typeof setTimeout> | undefined;
  let recovering = false;

  const skipFiller = (el: HTMLMediaElement) => {
    clearTimeout(skipTimer);
    const ranges = store.playout?.ranges;
    if (!ranges || el.paused || el.seeking) return;

    const t = el.currentTime;
    const skip = upcomingFillerSkip(ranges, t);
    if (!skip) return;
    // Still inside Safari's live hold-back: wait, it becomes seekable as the
    // playlist grows (and the filler keeps playing meanwhile).
    if (skip.target > seekableEnd(el)) return;
    // Don't fight a landing that rounds back into the filler.
    if (skip.target === lastSkipTarget && Date.now() - lastSkipAt < 3000)
      return;

    const wait = skip.fillerStart - jumpLead - t;
    if (wait <= 0) {
      lastSkipTarget = skip.target;
      lastSkipAt = Date.now();
      el.currentTime = skip.target;
    } else if (wait < armWithin) {
      // timeupdate only fires every ~250 ms; time the jump precisely instead.
      skipTimer = setTimeout(
        () => skipFiller(el),
        (wait / (el.playbackRate || 1)) * 1000
      );
    }
  };

  const recover = () => {
    const el = store.videoEl;
    // Off air: the stream ended on purpose; a new session reloads it.
    if (!el || recovering || store.playout?.offAir) return;
    recovering = true;
    const resumeAt = lastGoodTime;
    console.warn(
      `Stream stalled or errored; reloading at ${resumeAt.toFixed(1)}s`
    );

    el.addEventListener(
      "loadedmetadata",
      () => {
        el.currentTime = Math.min(resumeAt, seekableEnd(el));
        el.play().catch(() => {});
      },
      { once: true }
    );
    el.load();
    lastProgressAt = Date.now();
    setTimeout(() => (recovering = false), 10000);
  };

  const onTimeUpdate = () => {
    const el = store.videoEl;
    if (!el || el.error) return;
    if (el.currentTime !== lastGoodTime) lastProgressAt = Date.now();
    lastGoodTime = el.currentTime;
    skipFiller(el);
  };
  const onError = () => setTimeout(recover, 1000);
  const onVisibility = () => {
    if (document.visibilityState === "visible" && store.videoEl?.error)
      recover();
  };

  const stuckCheck = setInterval(() => {
    const el = store.videoEl;
    const tryingToPlay = el && !el.paused && !el.ended;
    if (tryingToPlay && Date.now() - lastProgressAt > stuckAfterMs) recover();
  }, 5000);

  watch(
    () => store.videoEl,
    (el, oldEl) => {
      oldEl?.removeEventListener("timeupdate", onTimeUpdate);
      oldEl?.removeEventListener("error", onError);
      el?.addEventListener("timeupdate", onTimeUpdate);
      el?.addEventListener("error", onError);
    },
    { immediate: true }
  );
  document.addEventListener("visibilitychange", onVisibility);

  onUnmounted(() => {
    clearInterval(stuckCheck);
    clearTimeout(skipTimer);
    document.removeEventListener("visibilitychange", onVisibility);
    store.videoEl?.removeEventListener("timeupdate", onTimeUpdate);
    store.videoEl?.removeEventListener("error", onError);
  });
}

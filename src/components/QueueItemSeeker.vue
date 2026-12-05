<script setup lang="ts">
import type { QueueItem } from "Viz";
import { computed } from "vue";
import { store } from "../store";
import { usePlayback } from "../composables/usePlayback";
import { formatDuration } from "../helpers";
import Seeker from "./Seeker.vue";

// Seeker for one queue item, in the item's own time (0 → its duration). The
// item airs as one or more video ranges in the stream (filler can be spliced
// in while it's still encoding), so item time maps across those ranges.
const props = defineProps<{ item: QueueItem }>();
const { currentVideoTime, seekableEnd } = usePlayback();

const ranges = computed(
  () =>
    store.playout?.ranges.filter(
      ({ type, queueItemId }) =>
        type === "video" && queueItemId === props.item.id
    ) ?? []
);

/** Stream time → item time (clamped to the item's released part). */
const toItemTime = (streamTime: number) => {
  let elapsed = 0;
  for (const { start, end } of ranges.value) {
    if (streamTime < start) return elapsed;
    if (streamTime < end) return elapsed + streamTime - start;
    elapsed += end - start;
  }
  return elapsed;
};

/** Item time → stream time, or undefined if not released yet. */
const toStreamTime = (itemTime: number) => {
  let remaining = itemTime;
  for (const { start, end } of ranges.value) {
    if (remaining <= end - start) return start + remaining;
    remaining -= end - start;
  }
  return undefined;
};

const released = computed(() => toItemTime(Infinity));
// While encoding, duration counts what's encoded so far, so the bar grows.
const duration = computed(() =>
  Math.max(props.item.video?.duration ?? 0, released.value)
);
const played = computed(() => toItemTime(currentVideoTime.value));
const seekable = computed(() => toItemTime(seekableEnd.value));

const seek = (itemTime: number) => {
  const streamTime = toStreamTime(itemTime);
  if (streamTime === undefined) return;
  const time = Math.min(streamTime, seekableEnd.value);
  const { videoEl } = store;
  if (videoEl.fastSeek) videoEl.fastSeek(time);
  else videoEl.currentTime = time;
};
</script>

<template>
  <div class="item-seeker">
    <small class="time">{{ formatDuration(played) }}</small>
    <Seeker
      :value="played"
      :max="duration"
      :seekable-max="seekable"
      @seek="seek"
    />
    <small class="time">{{ formatDuration(duration) }}</small>
  </div>
</template>

<style scoped>
.item-seeker {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-basis: 100%;
  padding-top: 0.25rem;

  .time {
    min-width: 3em;
    font-variant-numeric: tabular-nums;
  }
  .time:last-child {
    text-align: right;
  }
}
</style>

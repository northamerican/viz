<script lang="ts">
/** A row's scrub controls, so a drag that starts on one row can scrub
 *  whichever row the pointer is over. */
type Scrubber = {
  /** Show the item time at clientX, seeking there too if live. False if
   *  this row can't be scrubbed. */
  scrubAt: (clientX: number, live: boolean) => boolean;
  /** Seek to the shown position, ending a drag that only previewed. */
  commit: () => void;
  /** Stop showing the dragged position: now, or once the player catches up. */
  release: (immediately: boolean) => void;
};
const scrubbers = new WeakMap<Element, Scrubber>();

/** Scrubber of the queue row at a viewport point, if any. */
const scrubberAt = (x: number, y: number) => {
  const row = document.elementFromPoint(x, y)?.closest(".queue-row");
  return row ? scrubbers.get(row) : undefined;
};

// When anything last scrolled. Scroll events don't bubble, so catch them on
// the way down, whichever element scrolls the queue.
let lastScrollAt = -Infinity;
document.addEventListener("scroll", () => (lastScrollAt = performance.now()), {
  capture: true,
  passive: true,
});
</script>

<script setup lang="ts">
import { isRemote, sendControl, sendSeek } from "../tvControl";
import type { QueueItem } from "Viz";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { store } from "../store";
import { formatDuration, trackArtistsJoin } from "../helpers";
import ListItem from "./ListItem.vue";
import ActionsMenu from "./ActionsMenu.vue";
import {
  canScrubRow,
  classifyPress,
  touchedWhileScrolling,
} from "../scrubGesture";

// One queue item. Its background doubles as a seeker over the item's own time
// (0 → its duration): drag across the row to scrub, click to play it. A drag
// can roam onto other rows and scrubs whichever one is under the pointer.
const props = defineProps<{
  item: QueueItem;
  icon: string;
  actions: InstanceType<typeof ActionsMenu>["$props"]["options"];
  queueActive: boolean;
  /** Seconds into the song where this (inactive) queue resumes. */
  resumeAt?: number;
  isCurrent: boolean;
  /** Playhead (stream time). Only the current row reads it. */
  getCurrentTime: () => number;
  seekableEnd: number;
}>();

const isInterstitial = computed(() => props.item.type === "interstitial");

// The item airs as one or more video ranges in the stream (filler can be
// spliced in while it's still encoding), so item time maps across them.
const ranges = computed(() =>
  props.queueActive
    ? (store.playout?.ranges.filter(
        ({ type, queueItemId }) =>
          type === "video" && queueItemId === props.item.id
      ) ?? [])
    : []
);

// A song resumed mid-way starts at its first range's videoOffset.
const firstOffset = computed(() => ranges.value[0]?.videoOffset ?? 0);

/** Stream time → item time (clamped to the item's released part). */
const toItemTime = (streamTime: number) => {
  let elapsed = firstOffset.value;
  for (const { start, end } of ranges.value) {
    if (streamTime < start) return elapsed;
    if (streamTime < end) return elapsed + streamTime - start;
    elapsed += end - start;
  }
  return elapsed;
};

/** Item time → stream time, or undefined if not released yet (or before the resumed start). */
const toStreamTime = (itemTime: number) => {
  let remaining = itemTime - firstOffset.value;
  if (remaining < 0) return undefined;
  for (const { start, end } of ranges.value) {
    if (remaining <= end - start) return start + remaining;
    remaining -= end - start;
  }
  return undefined;
};

// While encoding, duration counts what's encoded so far, so the bar grows.
const duration = computed(() =>
  Math.max(props.item.video?.duration ?? 0, toItemTime(Infinity))
);
// Released isn't enough: Safari only seeks up to seekableEnd (live hold-back).
const seekable = computed(() => toItemTime(props.seekableEnd));
const playable = computed(() => seekable.value > 0);

const dragTime = ref<number | null>(null);
const played = computed(() => {
  if (dragTime.value !== null) return dragTime.value;
  return props.isCurrent ? toItemTime(props.getCurrentTime()) : 0;
});

const percentOfDuration = (seconds: number) =>
  duration.value ? `${Math.min(100, (seconds / duration.value) * 100)}%` : "0%";
const fill = computed(() => ({
  "--played": percentOfDuration(played.value),
  "--seekable": percentOfDuration(seekable.value),
}));

const seek = (itemTime: number) => {
  const streamTime = toStreamTime(itemTime);
  if (streamTime === undefined) return;
  const time = Math.min(streamTime, props.seekableEnd);
  if (isRemote) {
    sendSeek(time);
    return;
  }
  const { videoEl } = store;
  // fastSeek only within the playing item: when entering another item, a
  // keyframe snap could land in the previous one.
  if (props.isCurrent && videoEl.fastSeek) videoEl.fastSeek(time);
  else videoEl.currentTime = time;
};

const row = ref<InstanceType<typeof ListItem> | null>(null);
const rowEl = () => row.value?.$el as HTMLElement;

/** Horizontal position of clientX across the row, 0 → 1. */
const fractionAt = (clientX: number) => {
  const rect = rowEl().getBoundingClientRect();
  return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
};

/** Item time at clientX, capped at what's seekable. */
const itemTimeAt = (clientX: number) =>
  Math.min(fractionAt(clientX) * duration.value, seekable.value);

// Hovered position, kept as a fraction so the cursor updates as the seekable
// part grows under a still pointer.
const hoverFraction = ref<number | null>(null);
/** Pointer is over the striped, not-yet-seekable part: nothing to click. */
const overUnseekable = computed(
  () =>
    hoverFraction.value !== null &&
    hoverFraction.value * duration.value > seekable.value
);

/** Show the fill at itemTime right away, ahead of the player's timeupdate. */
const seekShowing = (itemTime: number) => {
  clearTimeout(dragTimeReset);
  dragTime.value = itemTime;
  seek(itemTime);
};

// Clicking the playing item seeks to the click; any other item starts from
// its top. Either way it plays.
const play = (e: PointerEvent) => {
  if (!playable.value) return;
  if (isRemote) {
    const streamTime = props.isCurrent
      ? toStreamTime(itemTimeAt(e.clientX))
      : ranges.value[0].start;
    if (streamTime === undefined) return;
    const time = Math.min(streamTime, props.seekableEnd);
    sendControl({ action: "playFrom", time });
    return;
  }
  const { videoEl } = store;
  if (props.isCurrent) seekShowing(itemTimeAt(e.clientX));
  // currentTime, not fastSeek: a keyframe snap could land in the previous item.
  else videoEl.currentTime = ranges.value[0].start;
  videoEl.play().catch(() => {});
};

let dragTimeReset: ReturnType<typeof setTimeout> | undefined;

const scrubber: Scrubber = {
  scrubAt(clientX, live) {
    if (!playable.value) return false;
    const itemTime = itemTimeAt(clientX);
    if (live) seekShowing(itemTime);
    else {
      clearTimeout(dragTimeReset);
      dragTime.value = itemTime;
    }
    return true;
  },
  commit() {
    if (dragTime.value !== null) seek(dragTime.value);
  },
  release(immediately) {
    clearTimeout(dragTimeReset);
    if (immediately) dragTime.value = null;
    // Hold the dragged position until the player reports the seek, so the
    // fill doesn't flash back (or vanish, if the row only now becomes current).
    else dragTimeReset = setTimeout(() => (dragTime.value = null), 500);
  },
};
onMounted(() => scrubbers.set(rowEl(), scrubber));
onBeforeUnmount(() => scrubbers.delete(rowEl()));

/** Press on this row. live: seek while dragging (mouse), else only preview
 *  and seek on release (touch, where a drag may yet turn out to be a scroll).
 *  target: the row being scrubbed, once dragging. */
let gesture: {
  startX: number;
  startY: number;
  startedAt: number;
  live: boolean;
  dragging: boolean;
  target?: Scrubber;
} | null = null;

const onPointerDown = (e: PointerEvent) => {
  if (e.button !== 0) return;
  // Crossed off: still in the stream, but it never plays, so nothing to seek.
  if (props.item.removed) return;
  if ((e.target as Element).closest(".actions")) return;
  // A finger landing on a moving list means "stop", not "scrub" or "play".
  const now = performance.now();
  if (touchedWhileScrolling(e.pointerType, now, lastScrollAt)) return;
  // Touch taps may not move first.
  hoverFraction.value = fractionAt(e.clientX);
  gesture = {
    startX: e.clientX,
    startY: e.clientY,
    startedAt: now,
    live: e.pointerType === "mouse",
    dragging: false,
  };
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
};

const onPointerMove = (e: PointerEvent) => {
  hoverFraction.value = fractionAt(e.clientX);
  if (!gesture) return;
  if (!gesture.dragging) {
    const kind = classifyPress(
      e.clientX - gesture.startX,
      e.clientY - gesture.startY,
      e.pointerType
    );
    if (kind === "pending") return;
    if (kind === "scroll") {
      // Leave it to the list; this press neither scrubs nor plays.
      gesture = null;
      hoverFraction.value = null;
      return;
    }
    if (!canScrubRow(e.pointerType, props.isCurrent)) {
      // Sideways on a row that isn't playing, on touch: nothing to do.
      gesture = null;
      hoverFraction.value = null;
      return;
    }
    gesture.dragging = true;
  }
  // Pointer capture keeps events here, so find the row actually under it. On
  // touch the drag stays on this (the playing) row, wherever the finger goes.
  const target = gesture.live ? scrubberAt(e.clientX, e.clientY) : scrubber;
  // Off the rows or on one that can't play: hold the last position.
  if (!target?.scrubAt(e.clientX, gesture.live)) return;
  if (target !== gesture.target) {
    gesture.target?.release(true);
    gesture.target = target;
  }
};

const onPointerUp = (e: PointerEvent) => {
  if (gesture) {
    if (gesture.dragging) {
      if (!gesture.live) {
        // The song moved on mid-drag: don't jump back to it.
        if (!props.isCurrent) return cancelGesture();
        gesture.target?.commit();
      }
    } else {
      // The list moved under the tap after all: it was a scroll. (A
      // sideways drag can't pan the list, so it needs no such check.)
      if (lastScrollAt > gesture.startedAt) return cancelGesture();
      if (!overUnseekable.value) play(e);
    }
  }
  endGesture();
};

const endGesture = () => {
  // A click seeks this row; a drag, whichever row it ended up scrubbing.
  (gesture?.target ?? scrubber).release(false);
  gesture = null;
};

/** The browser took the press over (it's scrolling): drop a previewed
 *  position unseen. A live drag has seeked already, so keep what it did. */
const cancelGesture = () => {
  if (gesture && !gesture.live) {
    gesture.target?.release(true);
    gesture = null;
    hoverFraction.value = null;
    return;
  }
  endGesture();
};
</script>

<template>
  <ListItem
    ref="row"
    :class="[
      'queue-row',
      {
        compact: isInterstitial,
        current: isCurrent,
        dragging: dragTime !== null,
        playable,
        unplayable: !playable,
        removed: item.removed,
        'over-unseekable': overUnseekable,
        downloading: item.video?.downloading,
      },
    ]"
    :style="fill"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="cancelGesture"
    @pointerleave="hoverFraction = null"
  >
    <div
      v-if="!item.removed && (queueActive || item.video?.downloading)"
      class="seek-bg"
      aria-hidden="true"
    />
    <UIcon
      :name="isCurrent ? 'i-lucide-audio-lines' : icon"
      class="track-type size-4"
      :class="isCurrent ? 'text-primary' : 'text-dimmed'"
    />
    <div class="track-info">
      <div class="track-title">
        <strong
          class="track-name"
          :class="{ 'text-primary': isCurrent }"
          :title="item.track.name"
          v-text="item.track.name"
        />
        <!-- Loading shows as the moving stripes in .seek-bg instead. -->
        <span v-if="!item.video?.downloading" class="track-state">
          <UTooltip
            v-if="item.video?.error || item.error"
            :text="item.video?.error || item.error"
          >
            <UIcon name="i-lucide-circle-alert" class="size-3.5 text-error" />
          </UTooltip>
          <UTooltip v-else-if="!item.video?.downloaded" text="No video yet">
            <UIcon name="i-lucide-cloud-off" class="size-3.5 text-dimmed" />
          </UTooltip>
        </span>
      </div>
      <span v-if="resumeAt !== undefined" class="block text-xs text-muted">
        Resumes here · {{ formatDuration(resumeAt) }}
      </span>
      <span
        v-if="!isInterstitial"
        class="track-artists"
        :title="trackArtistsJoin(item.track.artists)"
        v-text="trackArtistsJoin(item.track.artists)"
      />
    </div>
    <span
      v-if="item.video?.duration"
      class="track-length text-xs text-muted tabular-nums"
      v-text="formatDuration(item.video.duration)"
    />
    <div v-if="!item.removed" class="actions">
      <ActionsMenu :options="actions" />
    </div>
  </ListItem>
</template>

<style scoped>
.queue-row {
  position: relative;
  /* Own stacking context: the z-index -1 background sits above the row's
     hover background but under its content. */
  isolation: isolate;
  user-select: none;
  -webkit-user-select: none;
  /* Vertical swipes scroll the list; horizontal ones scrub. */
  touch-action: pan-y;

  &.playable:not(.over-unseekable) {
    cursor: pointer;
  }

  /* Deleted but still in the stream until a new one starts: crossed off. */
  &.removed {
    cursor: default;
    color: var(--ui-text-dimmed);

    .track-name,
    .track-artists {
      text-decoration: line-through;
    }
  }

  /* Not in the stream yet (or can't air): dimmed but still readable. */
  &.unplayable {
    color: var(--ui-text-muted);
  }
}

/* played | seekable | not seekable yet (striped) */
.seek-bg {
  position: absolute;
  inset: 0;
  z-index: -1;
  border-radius: inherit;
  overflow: hidden;
  pointer-events: none;
  visibility: hidden;
  background: linear-gradient(
      to right,
      color-mix(in oklab, var(--ui-primary) 16%, transparent) 0 var(--played),
      transparent 0
    )
    no-repeat;

  /* Stripes span the whole row (so they stay put as seekable grows) and are
     clipped to the unseekable part. One tile is one horizontal period, so
     shifting by a tile width loops seamlessly. */
  &::after {
    --stripe: color-mix(in oklab, var(--ui-text) 7%, transparent);
    --tile: 11px;
    content: "";
    position: absolute;
    inset: 0;
    clip-path: inset(0 0 0 var(--seekable));
    background: linear-gradient(
        -45deg,
        var(--stripe) 25%,
        transparent 0 50%,
        var(--stripe) 0 75%,
        transparent 0
      )
      0 0 / var(--tile) var(--tile);
  }
}

/* Shown on the playing row, on others while hovered or dragged, and on
   loading rows. */
.queue-row:is(.current, .dragging, .downloading, :hover) .seek-bg {
  visibility: visible;
}

/* Loading: stripes drift slowly rightward. */
.queue-row.downloading .seek-bg::after {
  animation: stripes-drift 1.2s linear infinite;
}

@keyframes stripes-drift {
  to {
    background-position-x: var(--tile);
  }
}

@media (prefers-reduced-motion: reduce) {
  .queue-row.downloading .seek-bg::after {
    animation: none;
  }
}

.track-type,
.track-length {
  flex: none;
}

/* Name and artists stay on one line each, cut off with an ellipsis. */
.track-info {
  /* Let the flex row shrink this below its text's width. */
  flex: 1;
  min-width: 0;

  .track-title {
    display: flex;
    align-items: baseline;
  }

  .track-name {
    font-weight: 500;
  }

  .track-artists {
    font-size: var(--text-sm);
    color: var(--ui-text-muted);
  }

  .track-name,
  .track-artists {
    display: block;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* Status icon stays visible however long the name is. */
  .track-state {
    flex: none;
    display: inline-flex;
    align-self: center;
    &:not(:empty) {
      margin-left: 0.375rem;
    }
  }
}
</style>

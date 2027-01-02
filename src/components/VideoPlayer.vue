<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import { store } from "../store";
import { aspectRatioWide, m3u8Path } from "../consts";
import { usePlayback } from "../composables/usePlayback";
import AirPlayControl from "./AirPlayControl.vue";
import Seeker from "./Seeker.vue";
import PreviewPlayer from "./PreviewPlayer.vue";
import { useAirPlayState } from "../composables/useAirPlayState";
import { isRemote, tvAvailable } from "../tvControl";
import { useJump } from "../composables/useJump";
import { formatDuration, nowPlayingText, videoThumbnailUrl } from "../helpers";
const {
  isPlaying,
  queueTime,
  queueTotal,
  currentRange,
  currentQueueItem,
  playPause,
  skipBy,
  nextTrack,
  previousTrack,
  canNext,
  canPrevious,
  seekBar,
  previewBar,
} = usePlayback();
const { jumping } = useJump();
const { isAirPlaying } = useAirPlayState();

// Shown beside the video like a queue row: name over artists, and filler as
// "Standby" with no artists line.
const nowPlaying = computed(() =>
  nowPlayingText(currentQueueItem.value?.track, currentRange.value?.type)
);
// While casting, the box shows the song's thumbnail, not the (hidden) frame;
// so does a remote (the host page on a phone), which has no player.
const castingThumbnail = computed(() =>
  videoThumbnailUrl(currentQueueItem.value?.video)
);
// import "../hlsjs.ts";

// AirPlay receivers fetch this URL themselves, so it must point at the LAN
// address (store.appUrl) even when the page was opened via 127.0.0.1/localhost.
// The session id changes when the stream restarts (Play, off-air → new video),
// which makes the player (and any AirPlay receiver) load the new stream.
const mediaSrc = computed(() => {
  if (!store.appUrl || !store.playout) return undefined;
  const url = new URL(m3u8Path, store.appUrl);
  url.searchParams.set("s", store.playout.sessionId);
  return url.href;
});

// The bar spans everything queued. While dragging it shows (and previews)
// where the thumb is; releasing jumps there once.
const dragTime = ref<number | null>(null);
let dragTimeReset: ReturnType<typeof setTimeout> | undefined;
const onPreview = (time: number) => {
  clearTimeout(dragTimeReset);
  dragTime.value = time;
  previewBar(time);
};
const endDrag = () => {
  clearTimeout(dragTimeReset);
  dragTime.value = null;
  store.previewPoint = null;
};
const onSeek = (time: number) => {
  seekBar(time);
  store.previewPoint = null;
  // Hold the released position until the player reports the jump, so the
  // thumb doesn't flash back first.
  clearTimeout(dragTimeReset);
  dragTimeReset = setTimeout(() => (dragTime.value = null), 500);
};
onBeforeUnmount(() => clearTimeout(dragTimeReset));
// A remote has nothing to control while the host page is closed.
const noTv = computed(() => isRemote && !tvAvailable.value);

// The preview shows the picture as it lands on the TV. The stream is stretched
// by receiver/display (see processVideo), so: fit the frame into a box at the
// receiver's ratio, as the receiver does, then squash that box to the
// display's ratio, as the display does. Before settings load, no correction.
// Heights are set in CSS (smaller on phones); widths scale from them.
const receiverAspectRatio = computed(
  () => store.settings.receiverAspectRatio || aspectRatioWide
);
const displayAspectRatio = computed(
  () => store.settings.displayAspectRatio || receiverAspectRatio.value
);
const screenWidth = computed(
  () => `calc(var(--screen-h) * ${displayAspectRatio.value})`
);
const receiverWidth = computed(
  () => `calc(var(--screen-h) * ${receiverAspectRatio.value})`
);
const displaySquish = computed(
  () => displayAspectRatio.value / receiverAspectRatio.value
);

// Phones get big, evenly stretched transport buttons; wider screens the
// compact group.
const transportUi = {
  base: "max-sm:flex-1 max-sm:justify-center max-sm:py-3.5",
  leadingIcon: "max-sm:size-6",
};

// The bar is the whole active queue: elapsed is where the TV is in it, even
// after a jump started a new stream partway in.
const barTime = computed(() => dragTime.value ?? queueTime.value);
const currentTimeDisplay = computed(() => formatDuration(barTime.value));
</script>

<template>
  <section
    class="player flex flex-wrap items-center gap-4 rounded-xl bg-elevated/40 p-3 ring ring-default"
  >
    <!-- Kept rendered (transparent, not display:none) while casting, so Safari
         keeps treating the video as a rendered element. -->
    <div
      class="screen relative rounded-lg ring ring-default"
      :class="{ casting: isAirPlaying }"
    >
      <template v-if="isRemote">
        <img
          v-if="castingThumbnail"
          :src="castingThumbnail"
          alt=""
          class="absolute inset-0 size-full cursor-pointer object-cover"
          @click="playPause"
        />
        <div v-else class="absolute inset-0 flex items-center justify-center">
          <UIcon name="i-lucide-tv" class="size-8 text-dimmed" />
        </div>
      </template>
      <video
        v-else
        id="video"
        :ref="(el) => (store.videoEl = el as HTMLMediaElement)"
        :src="mediaSrc"
        @click="playPause"
        playsinline
      />
      <template v-if="isAirPlaying">
        <img
          v-if="castingThumbnail"
          :src="castingThumbnail"
          alt=""
          class="pointer-events-none absolute inset-0 size-full object-cover"
        />
        <div
          class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 text-xs"
          :class="
            castingThumbnail
              ? 'casting-label bg-black/45 text-white'
              : 'text-muted'
          "
        >
          <UIcon
            name="i-lucide-airplay"
            class="size-6"
            :class="castingThumbnail ? 'text-white' : 'text-primary'"
          />
          Playing on AirPlay
        </div>
      </template>
      <PreviewPlayer :width="receiverWidth" :squash="displaySquish" />
    </div>
    <div class="deck flex min-w-64 flex-1 flex-col gap-3">
      <div class="now-playing flex min-w-0 items-center gap-3">
        <div class="min-w-0 flex-1">
          <template v-if="nowPlaying">
            <p
              class="truncate text-base font-semibold"
              v-text="nowPlaying.name"
            />
            <p
              class="truncate text-sm text-muted"
              v-text="nowPlaying.artists"
            />
          </template>
          <template v-else>
            <p class="truncate text-base font-semibold text-dimmed">
              Nothing playing
            </p>
            <p class="truncate text-sm text-dimmed">
              Pick a queue and press Play
            </p>
          </template>
        </div>
        <AirPlayControl v-if="!isRemote" />
        <UBadge
          v-else
          icon="i-lucide-tv"
          :label="noTv ? 'TV not playing' : 'Remote'"
          :aria-label="noTv ? 'TV not playing' : 'Remote'"
          color="neutral"
          variant="subtle"
          class="flex-none"
          :ui="{ label: noTv ? '' : 'max-sm:hidden' }"
        />
      </div>
      <div class="controls flex flex-wrap items-center gap-1">
        <UFieldGroup class="transport">
          <UTooltip text="Previous track">
            <UButton
              icon="i-lucide-skip-back"
              color="neutral"
              variant="outline"
              :ui="transportUi"
              aria-label="Previous track"
              :disabled="!canPrevious || noTv || jumping"
              @click="previousTrack"
            />
          </UTooltip>
          <UTooltip text="Back 10 seconds">
            <UButton
              icon="i-lucide-rotate-ccw"
              color="neutral"
              variant="outline"
              :ui="transportUi"
              aria-label="Back 10 seconds"
              :disabled="queueTime <= 0 || noTv || jumping"
              @click="skipBy(-10)"
            />
          </UTooltip>
          <UButton
            :icon="isPlaying ? 'i-lucide-pause' : 'i-lucide-play'"
            :aria-label="isPlaying ? 'Pause' : 'Play'"
            :ui="transportUi"
            :disabled="noTv"
            @click="playPause"
          />
          <UTooltip text="Forward 10 seconds">
            <UButton
              icon="i-lucide-rotate-cw"
              color="neutral"
              variant="outline"
              :ui="transportUi"
              aria-label="Forward 10 seconds"
              :disabled="queueTime >= queueTotal || noTv || jumping"
              @click="skipBy(10)"
            />
          </UTooltip>
          <UTooltip text="Next track">
            <UButton
              icon="i-lucide-skip-forward"
              color="neutral"
              variant="outline"
              :ui="transportUi"
              aria-label="Next track"
              :disabled="!canNext || noTv || jumping"
              @click="nextTrack"
            />
          </UTooltip>
        </UFieldGroup>
        <span class="time-display ml-2 text-right">{{
          currentTimeDisplay
        }}</span>
        <Seeker
          :value="barTime"
          :max="queueTotal"
          :disabled="noTv || queueTotal <= 0 || jumping"
          @preview="onPreview"
          @seek="onSeek"
          @cancel="endDrag"
        />
        <span class="time-display">{{
          queueTotal ? formatDuration(queueTotal) : "–"
        }}</span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.player {
  --screen-h: 135px;
}

/* A fixed size at the display's ratio, whatever the stream or window. */
.screen {
  flex: none;
  width: v-bind(screenWidth);
  height: var(--screen-h);
  overflow: hidden;
  background: #000;

  /* The receiver's output (frame letterboxed into its ratio), squashed
     horizontally to the display's ratio. */
  video {
    display: block;
    width: v-bind(receiverWidth);
    /* Wider than the box before the squash; Tailwind's preflight caps video
       at max-width: 100%, which would squash it twice. */
    max-width: none;
    height: 100%;
    object-fit: contain;
    transform: scaleX(v-bind(displaySquish));
    transform-origin: left top;
    cursor: pointer;
  }

  /* Safari can keep drawing the video's last frame after AirPlay connects
     (seen before the first play), until a new frame renders. Transparency
     hides that layer, while the element stays rendered (unlike
     display:none or visibility:hidden). */
  &.casting video {
    opacity: 0;
    pointer-events: none;
  }
}

.casting-label {
  text-shadow: 0 1px 3px rgb(0 0 0 / 0.6);
}

/* Fixed widths, so the row doesn't shift as the time text changes. */
.time-display {
  flex: none;
  width: 4.5em;
  font-size: var(--text-xs);
  color: var(--ui-text-muted);
  font-variant-numeric: tabular-nums;
}

.controls :deep(.seeker) {
  flex: 1;
  min-width: 8rem;
}

/* Phones: a small thumbnail beside the title, then the transport buttons
   across the full width, then the seek bar with the times either side. */
@media (max-width: 639px) {
  .player {
    --screen-h: 64px;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 0.75rem;
  }
  .deck {
    display: contents;
  }
  .now-playing {
    grid-column: 2;
  }
  .controls {
    grid-column: 1 / -1;
    row-gap: 0.75rem;
  }
  .transport {
    flex-basis: 100%;
  }
  .time-display {
    width: auto;
    min-width: 3.5em;
  }
  .time-display:first-of-type {
    margin-left: 0;
    text-align: left;
  }
}
</style>

<script setup lang="ts">
import { computed } from "vue";
import { store } from "../store";
import { aspectRatioWide, m3u8Path } from "../consts";
import TvState from "./TvState.vue";
import { usePlayback } from "../composables/usePlayback";
import AirPlayControl from "./AirPlayControl.vue";
import Seeker from "./Seeker.vue";
import { useAirPlayState } from "../composables/useAirPlayState";
import { formatDuration, trackArtistsJoin } from "../helpers";
const {
  currentVideoTime,
  isPlaying,
  totalDuration,
  seekableEnd,
  currentRange,
  currentQueueItem,
  playPause,
  skipBy,
  nextTrack,
  nextTrackStart,
  previousTrack,
} = usePlayback();
const { isAirPlaying } = useAirPlayState();

// Shown beside the video like a queue row: name over artists, and filler as
// "Standby" with no artists line.
const nowPlaying = computed(() => {
  const track = currentQueueItem.value?.track;
  if (track)
    return { name: track.name, artists: trackArtistsJoin(track.artists) };
  if (currentRange.value?.type === "filler")
    return { name: "Standby", artists: "" };
  return null;
});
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

// The bar spans everything queued, but only the released part is seekable.
const seekTo = (time: number) => store.videoEl.fastSeek(time);

// The preview shows the picture as it lands on the TV. The stream is stretched
// by receiver/display (see processVideo), so: fit the frame into a box at the
// receiver's ratio, as the receiver does, then squash that box to the
// display's ratio, as the display does. Before settings load, no correction.
const screenHeight = 135;
const screenHeightPx = `${screenHeight}px`;
const receiverAspectRatio = computed(
  () => store.settings.receiverAspectRatio || aspectRatioWide
);
const displayAspectRatio = computed(
  () => store.settings.displayAspectRatio || receiverAspectRatio.value
);
const screenWidth = computed(
  () => `${screenHeight * displayAspectRatio.value}px`
);
const receiverWidth = computed(
  () => `${screenHeight * receiverAspectRatio.value}px`
);
const displaySquish = computed(
  () => displayAspectRatio.value / receiverAspectRatio.value
);

const currentTimeDisplay = computed(() =>
  formatDuration(currentVideoTime.value)
);
</script>

<template>
  <section class="player">
    <!-- Kept rendered (transparent, not display:none) while casting, so Safari
         keeps treating the video as a rendered element. -->
    <div class="screen" :class="{ casting: isAirPlaying }">
      <video
        id="video"
        :ref="(el) => (store.videoEl = el as HTMLMediaElement)"
        :src="mediaSrc"
        @click="playPause"
        playsinline
      />
    </div>
    <div class="deck">
      <div class="now-playing">
        <template v-if="nowPlaying">
          <strong class="track-name" v-text="nowPlaying.name" />
          <span
            v-if="nowPlaying.artists"
            class="track-artists"
            v-text="nowPlaying.artists"
          />
        </template>
      </div>
      <div class="controls">
        <button
          @click="previousTrack"
          :disabled="!store.playout"
          title="Previous track"
          aria-label="Previous track"
        >
          ⏮
        </button>
        <button
          @click="skipBy(-10)"
          :disabled="currentVideoTime <= 0"
          title="Back 10 seconds"
          aria-label="Back 10 seconds"
        >
          ⏪
        </button>
        <button @click="playPause">{{ isPlaying ? "⏸" : "▶" }}</button>
        <button
          @click="skipBy(10)"
          :disabled="currentVideoTime >= seekableEnd"
          title="Forward 10 seconds"
          aria-label="Forward 10 seconds"
        >
          ⏩
        </button>
        <button
          @click="nextTrack"
          :disabled="nextTrackStart === undefined"
          title="Next track"
          aria-label="Next track"
        >
          ⏭
        </button>
        <small class="time-display time-display--current">{{
          currentTimeDisplay
        }}</small>
        <Seeker
          :value="currentVideoTime"
          :max="totalDuration"
          :seekable-max="seekableEnd"
          @seek="seekTo"
        />
        <small class="time-display time-display--total">{{
          totalDuration ? formatDuration(totalDuration) : "-"
        }}</small>
        <AirPlayControl />
        <TvState />
      </div>
    </div>
  </section>
</template>

<style scoped>
/* The preview screen at the top left, title and controls beside it. */
.player {
  display: flex;
  align-items: flex-start;
  gap: 1rem;

  /* A fixed size at the display's ratio, whatever the stream or window. */
  .screen {
    flex: none;
    width: v-bind(screenWidth);
    height: v-bind(screenHeightPx);
    overflow: hidden;
    background: #000;

    /* The receiver's output (frame letterboxed into its ratio), squashed
       horizontally to the display's ratio. */
    video {
      display: block;
      width: v-bind(receiverWidth);
      height: 100%;
      object-fit: contain;
      transform: scaleX(v-bind(displaySquish));
      transform-origin: left top;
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

  /* Takes the rest of the row, so a long title is cut with an ellipsis
     instead of widening it. */
  .deck {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
  }

  .now-playing {
    display: flex;
    flex-direction: column;
    padding: 12px 0;

    /* As in queue rows: one line each, cut with an ellipsis. */
    .track-name,
    .track-artists {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }

  /* A fixed width, independent of the window, the video and the title, so
     nothing in the row moves or resizes. Roomy enough for every button plus
     the fixed-width seeker; narrower windows clip it rather than squeeze. */
  .controls {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: flex-start;
    width: 920px;
    height: 24px;
    gap: 10px;

    /* Never shrunk by the buttons around it. */
    :deep(.seeker) {
      flex: none;
      width: 400px;
    }

    .time-display {
      display: block;
      width: 5em;
      font-variant-numeric: tabular-nums;
    }
    .time-display--current {
      text-align: right;
    }
    .time-display--total {
      text-align: left;
    }
  }
}
</style>

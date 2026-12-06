<script setup lang="ts">
import { computed } from "vue";
import { store } from "../store";
import { m3u8Path } from "../consts";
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
} = usePlayback();
const { isAirPlaying } = useAirPlayState();

// Shown in place of the video while casting.
const nowPlaying = computed(() => {
  const track = currentQueueItem.value?.track;
  if (track) return `${track.name} — ${trackArtistsJoin(track.artists)}`;
  return currentRange.value?.type === "filler" ? "Filler" : "";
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

const currentTimeDisplay = computed(() =>
  formatDuration(currentVideoTime.value)
);
</script>

<template>
  <section class="player">
    <div class="video" :class="{ casting: isAirPlaying }">
      <div v-if="isAirPlaying" class="airplay-status">
        <span>Playing on AirPlay</span>
        <strong v-if="nowPlaying" :title="nowPlaying">{{ nowPlaying }}</strong>
      </div>
      <!-- Collapsed rather than display:none while casting, so Safari keeps
           treating it as a rendered element. -->
      <video
        id="video"
        :ref="(el) => (store.videoEl = el as HTMLMediaElement)"
        :src="mediaSrc"
        @click="playPause"
        playsinline
      />
      <div class="controls">
        <button @click="playPause">{{ isPlaying ? "⏸" : "▶" }}</button>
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
/* Full width (no shrink-to-fit), so the casting title can use the whole
   viewport and nothing in here sizes itself off the title's length. */
.player {
  /* Viewport minus #app padding, capped at the video's usual width. */
  --player-width: min(calc(100vw - 2rem), calc(max(260px, 40vh) * 16 / 9));
  display: flex;
  justify-content: center;
  text-align: center;

  .video {
    display: flex;
    flex-direction: column;
    align-items: center;
    min-width: 0;

    video {
      display: flex;
      width: auto;
      max-height: 40vh;
      min-height: 260px;
      aspect-ratio: 16 / 9;
    }

    /* While casting the video collapses, so the title row spans the player. */
    &.casting {
      width: 100%;
    }

    &.casting video {
      height: 0;
      min-height: 0;
      pointer-events: none;
    }

    .airplay-status {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 12px 0;
      width: 100%;

      /* One line; past the viewport width it's cut with an ellipsis
         (full text in the tooltip). */
      strong {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
    }
  }

  /* Fixed to the video's width in both modes, so the seeker doesn't grow
     and shrink with the title. */
  .controls {
    display: flex;
    align-items: center;
    justify-content: center;
    width: var(--player-width);
    height: 24px;
    gap: 10px;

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

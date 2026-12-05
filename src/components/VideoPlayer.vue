<script setup lang="ts">
import { computed } from "vue";
import { store } from "../store";
import { m3u8Path } from "../consts";
import TvState from "./TvState.vue";
import { usePlayback } from "../composables/usePlayback";
import AirPlayControl from "./AirPlayControl.vue";
const { currentVideoTime, isPlaying, totalDuration, seekableEnd, playPause } =
  usePlayback();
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
const seekTo = (e: Event) => {
  const input = e.target as HTMLInputElement;
  const time = Math.min(+input.value, seekableEnd.value);
  if (time !== +input.value) input.value = String(time);
  store.videoEl.fastSeek(time);
};

const percentOfTotal = (seconds: number) =>
  totalDuration.value
    ? `${Math.min(100, (seconds / totalDuration.value) * 100)}%`
    : "0%";
const seekerFill = computed(() => ({
  "--played": percentOfTotal(currentVideoTime.value),
  "--seekable": percentOfTotal(seekableEnd.value),
}));

const currentTimeDisplay = computed(() => Math.round(currentVideoTime.value));
</script>

<template>
  <section class="player">
    <div class="video">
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
        <input
          class="seeker"
          type="range"
          :value="currentVideoTime"
          min="0"
          step="0.1"
          :max="totalDuration"
          :style="seekerFill"
          title="Shaded: queued, not seekable yet"
          @input="seekTo"
        />
        <small class="time-display time-display--total">{{
          totalDuration || "-"
        }}</small>
        <AirPlayControl />
        <TvState />
      </div>
    </div>
  </section>
</template>

<style scoped>
.player {
  display: flex;
  justify-content: center;
  text-align: center;
  margin: 0 auto;

  .video {
    display: flex;
    flex-direction: column;

    video {
      display: flex;
      width: auto;
      max-height: 40vh;
      min-height: 260px;
      aspect-ratio: 16 / 9;
    }
  }

  .controls {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 24px;
    gap: 10px;

    /* played | seekable | queued (downloaded, not released into the stream yet) */
    .seeker {
      flex-grow: 1;
      height: 6px;
      border-radius: 3px;
      appearance: none;
      -webkit-appearance: none;
      background: linear-gradient(
        to right,
        var(--primary) 0 var(--played),
        color-mix(in srgb, var(--primary) 45%, transparent) 0 var(--seekable),
        color-mix(in srgb, var(--primary) 15%, transparent) 0
      );
      cursor: pointer;
    }
    .seeker::-webkit-slider-thumb {
      -webkit-appearance: none;
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: var(--primary);
    }
    .seeker::-moz-range-thumb {
      width: 14px;
      height: 14px;
      border: none;
      border-radius: 50%;
      background: var(--primary);
    }
    .time-display {
      display: block;
      width: 4em;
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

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
  skipBy,
  nextTrack,
  nextTrackStart,
  previousTrack,
} = usePlayback();
const { isAirPlaying } = useAirPlayState();

// Shown in place of the video while casting, like a queue row: name over
// artists, and filler as "Standby" with no artists line.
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

const currentTimeDisplay = computed(() =>
  formatDuration(currentVideoTime.value)
);
</script>

<template>
  <section class="player">
    <div class="video" :class="{ casting: isAirPlaying }">
      <div v-if="isAirPlaying" class="airplay-status">
        <template v-if="nowPlaying">
          <strong
            class="track-name"
            v-text="nowPlaying.name"
          />
          <span
            v-if="nowPlaying.artists"
            class="track-artists"
            v-text="nowPlaying.artists"
          />
        </template>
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
/* Full width (no shrink-to-fit), so the casting title can use the whole
   viewport and nothing in here sizes itself off the title's length. */
.player {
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

    /* Safari can keep drawing the video's last frame at its old size after
       the box collapses (seen when AirPlay connects before the first play),
       until a new frame renders. Transparency hides that layer too, while the
       element stays rendered (unlike display:none or visibility:hidden). */
    &.casting video {
      height: 0;
      min-height: 0;
      opacity: 0;
      pointer-events: none;
    }

    .airplay-status {
      display: flex;
      flex-direction: column;
      padding: 12px 0;
      width: 100%;

      /* As in queue rows: one line each, cut with an ellipsis past the
         viewport width. */
      .track-name,
      .track-artists {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
    }
  }

  /* A fixed width, independent of the viewport, the video and the title, so
     nothing in the row moves or resizes. Roomy enough for every button plus
     the fixed-width seeker; narrower windows clip it rather than squeeze. */
  .controls {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: center;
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

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { store } from "../store";
import { useAirPlayState } from "../composables/useAirPlayState";

const availabilityEvent = "webkitplaybacktargetavailabilitychanged";
// @ts-expect-error WebKit vendor specific
const canAirPlay = !!window.WebKitPlaybackTargetAvailabilityEvent;

const { isAirPlaying } = useAirPlayState();

const available = ref(false);
const onAvailabilityChanged = (event: Event) => {
  // @ts-expect-error WebKit vendor specific
  available.value = event.availability !== "not-available";
};

const showPicker = () =>
  // @ts-expect-error WebKit vendor specific
  store.videoEl.webkitShowPlaybackTargetPicker();

// The listener goes on the shared video element, which outlives this
// component; remove it from the same element it was added to.
let videoEl: HTMLMediaElement | null = null;
onMounted(() => {
  if (!canAirPlay) return;
  videoEl = store.videoEl;
  videoEl?.addEventListener(availabilityEvent, onAvailabilityChanged);
});
onUnmounted(() => {
  videoEl?.removeEventListener(availabilityEvent, onAvailabilityChanged);
});
</script>

<template>
  <!-- v-show, not the hidden attribute: the inline-flex below would beat it. -->
  <span v-show="available" class="airplay-control">
    <UTooltip :text="isAirPlaying ? 'Playing on AirPlay' : 'AirPlay'">
      <UButton
        icon="i-lucide-airplay"
        :color="isAirPlaying ? 'primary' : 'neutral'"
        :variant="isAirPlaying ? 'soft' : 'ghost'"
        :label="isAirPlaying ? 'AirPlay' : undefined"
        aria-label="AirPlay"
        @click="showPicker"
      />
    </UTooltip>
    <!-- Always laid out (just faded) so the row never shifts. -->
    <span
      class="indicator"
      :class="{ on: isAirPlaying }"
      role="status"
      :aria-label="isAirPlaying ? 'Playing on AirPlay' : undefined"
    />
  </span>
</template>

<style scoped>
.airplay-control {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.indicator {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--ui-primary);
  opacity: 0;
  transition: opacity 0.3s;

  &.on {
    opacity: 1;
    animation: pulse 2.4s ease-in-out infinite;
  }
}

/* A slow halo, so it reads as "live" without drawing the eye. */
@keyframes pulse {
  0%,
  100% {
    box-shadow: 0 0 0 0 color-mix(in oklab, var(--ui-primary) 55%, transparent);
  }
  50% {
    box-shadow: 0 0 0 4px transparent;
  }
}

@media (prefers-reduced-motion: reduce) {
  .indicator.on {
    animation: none;
  }
}
</style>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { store } from "../store";

const availabilityEvent = "webkitplaybacktargetavailabilitychanged";
// @ts-expect-error WebKit vendor specific
const canAirPlay = !!window.WebKitPlaybackTargetAvailabilityEvent;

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
  <button :hidden="!available" @click="showPicker">AirPlay</button>
</template>

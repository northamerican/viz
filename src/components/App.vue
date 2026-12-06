<script setup lang="ts">
import VideoPlayer from "./VideoPlayer.vue";
import Library from "./Library.vue";
import { onBeforeUnmount, onMounted } from "vue";
import { vizEventListener } from "../vizEventListener";
import { useMediaSessionMetadata } from "../composables/useMediaSessionMetadata";
import { useStreamGuards } from "../composables/useStreamGuards";
import { useSpaceToPlayPause } from "../composables/useSpaceToPlayPause";
import { store } from "../store";
import { onEnsureFiller } from "../store.telefunc";

useMediaSessionMetadata();
useStreamGuards();
useSpaceToPlayPause();

onMounted(() => {
  store.updateAppUrl();
  store.updatePlayout();
  // Loaded here, not in the Settings modal: the queue reads these settings
  // (e.g. downloadQueueItems) whether or not the modal has ever been opened.
  store.updateSettings();
  // Download/encode the looping filler if it isn't cached yet.
  onEnsureFiller();

  const eventSource = vizEventListener();

  onBeforeUnmount(() => {
    eventSource.close();
  });
});
</script>

<template>
  <main>
    <VideoPlayer />
    <Library />
  </main>
</template>

<style scoped>
/* The player takes its natural height; the library gets the rest. */
main {
  display: flex;
  flex-direction: column;
  height: 100%;
  gap: 1rem;

  > * {
    flex: none;
  }

  > .library {
    flex: 1;
    min-height: 0;
  }
}
</style>

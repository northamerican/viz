<script setup lang="ts">
import VideoPlayer from "./VideoPlayer.vue";
import Library from "./Library.vue";
import Settings from "./Settings.vue";
import { onBeforeUnmount, onMounted } from "vue";
import { vizEventListener } from "../vizEventListener";
import { useMediaSessionMetadata } from "../composables/useMediaSessionMetadata";
import { useStreamGuards } from "../composables/useStreamGuards";
import { store } from "../store";
import { onEnsureFiller } from "../store.telefunc";

useMediaSessionMetadata();
useStreamGuards();

onMounted(() => {
  store.updateAppUrl();
  store.updatePlayout();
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
    <Settings />
  </main>
</template>

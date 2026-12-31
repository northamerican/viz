<script setup lang="ts">
import VideoPlayer from "./VideoPlayer.vue";
import Library from "./Library.vue";
import Settings from "./Settings.vue";
import TvState from "./TvState.vue";
import { onBeforeUnmount, onMounted, ref } from "vue";
import { vizEventListener } from "../vizEventListener";
import { useMediaSessionMetadata } from "../composables/useMediaSessionMetadata";
import { useStreamGuards } from "../composables/useStreamGuards";
import { useSpaceToPlayPause } from "../composables/useSpaceToPlayPause";
import { useReportPlayhead } from "../composables/useReportPlayhead";
import { isHostHostname } from "../playhead";
import { store } from "../store";
import { onEnsureFiller } from "../store.telefunc";

useMediaSessionMetadata();
useStreamGuards();
useSpaceToPlayPause();
const isHost = isHostHostname(location.hostname);
if (isHost) useReportPlayhead();

const settingsOpen = ref(false);

onMounted(() => {
  store.updateAppUrl();
  store.updatePlayout();
  if (!isHost) store.updatePlayhead();
  // Loaded here, not in the Settings modal: the queue reads these settings
  // (e.g. downloadQueueItems) whether or not the modal has ever been opened.
  store.updateSettings();
  // Download/encode the looping filler if it isn't cached yet.
  onEnsureFiller();

  const eventSource = vizEventListener();
  // Guests' play/pause: this page's player is what drives the TV. (Safari
  // allows play() here once the page has been interacted with, e.g. Play.)
  if (isHost) {
    eventSource.addEventListener("control:play", () => {
      if (store.videoEl?.paused) store.videoEl.play().catch(() => {});
    });
    eventSource.addEventListener("control:pause", () => store.videoEl?.pause());
  }

  onBeforeUnmount(() => {
    eventSource.close();
  });
});
</script>

<template>
  <UApp :tooltip="{ delayDuration: 300 }">
    <!-- The player takes its natural height; the library gets the rest. -->
    <main class="flex h-full flex-col gap-3 p-3 sm:gap-4 sm:p-4">
      <header class="flex flex-none items-center justify-between gap-3 px-1">
        <div class="flex items-center gap-2.5">
          <img src="/android-chrome-192x192.png" alt="viz" class="size-8" />
          <span class="hidden text-sm text-muted sm:inline">
            music video box
          </span>
        </div>
        <div class="flex items-center gap-1">
          <TvState />
          <UTooltip text="Settings">
            <UButton
              icon="i-lucide-settings"
              color="neutral"
              variant="ghost"
              aria-label="Settings"
              @click="settingsOpen = true"
            />
          </UTooltip>
        </div>
      </header>
      <VideoPlayer class="flex-none" />
      <Library class="min-h-0 flex-1" />
    </main>
    <Settings v-model:open="settingsOpen" />
  </UApp>
</template>

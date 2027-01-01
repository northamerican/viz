<script setup lang="ts">
import { computed, onMounted, onUnmounted, watch } from "vue";
import { store } from "../store";
import { newTracksInterval } from "../consts";
import { onUpdateQueueFromPlaylists } from "./Queue.telefunc";
import Queue from "./Queue.vue";
import PanelHeader from "./PanelHeader.vue";

const activeQueue = computed(() => store.queues.find((queue) => queue.active));
// What the panel shows: the chosen queue, or the playing one.
const viewedQueue = computed(
  () =>
    store.queues.find((queue) => queue.id === store.view.queueId) ??
    activeQueue.value
);

// Only the queue on the TV picks up new tracks from its playlists on a timer.
let newTracksTimer: ReturnType<typeof setInterval> | undefined;
watch(
  () => activeQueue.value?.id,
  (queueId) => {
    clearInterval(newTracksTimer);
    if (!queueId) return;
    newTracksTimer = setInterval(
      () => onUpdateQueueFromPlaylists(queueId),
      newTracksInterval
    );
  },
  { immediate: true }
);
// Otherwise every remount (hot reload) stacks another poller that runs until
// the tab closes, each one spending API quota.
onUnmounted(() => clearInterval(newTracksTimer));

onMounted(async () => {
  await store.updateQueues();
});
</script>

<template>
  <Queue
    v-if="viewedQueue"
    :key="viewedQueue.id"
    :queue="viewedQueue"
    :queues="store.queues"
  />
  <template v-else>
    <PanelHeader title="Queue" />
    <UEmpty
      icon="i-lucide-list-music"
      title="No active queue"
      variant="naked"
      size="sm"
    />
  </template>
</template>

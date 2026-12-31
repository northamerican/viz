<script setup lang="ts">
import { computed, onMounted } from "vue";
import { store } from "../store";
import Queue from "./Queue.vue";
import PanelHeader from "./PanelHeader.vue";

const activeQueue = computed(() => store.queues.find((queue) => queue.active));

onMounted(async () => {
  await store.updateQueues();
});
</script>

<template>
  <div v-for="queue in store.queues" :key="queue.id">
    <Queue v-if="queue.active" :queue="queue" :queues="store.queues" />
  </div>
  <template v-if="!activeQueue">
    <PanelHeader title="Queue" />
    <UEmpty
      icon="i-lucide-list-music"
      title="No active queue"
      variant="naked"
      size="sm"
    />
  </template>
</template>

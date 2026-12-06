<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { onGetTvState, onToggleTv } from "./TvState.telefunc";

const tvState = ref<boolean>(null);

const toggleTv = async () => {
  tvState.value = await onToggleTv();
};

// TODO: handle offline/online events
const onOffline = () => console.log("isoffline");

onMounted(async () => {
  window.addEventListener("offline", onOffline);
  tvState.value = await onGetTvState();
});
onUnmounted(() => window.removeEventListener("offline", onOffline));
</script>

<template>
  <button @click="toggleTv" v-if="tvState !== null">
    {{ tvState ? "🌝" : "🌚" }}
  </button>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { onGetTvState, onToggleTv } from "./TvState.telefunc";

// undefined until the first check answers (button hidden), then on/off, or
// null when the state couldn't be read: the shortcut failed, the server was
// unreachable, or a reload cut the request off. Unknown still shows the
// button, and clicking it toggles as usual (unknown counts as off, so it
// turns the monitors on).
const tvState = ref<boolean | null>();

const toggleTv = async () => {
  try {
    tvState.value = await onToggleTv();
  } catch (error) {
    console.warn("TV toggle failed", error);
    tvState.value = null;
  }
};

const button = computed(() => {
  if (tvState.value === null)
    return { icon: "i-lucide-monitor", tip: "TV state unknown: toggle" };
  return tvState.value
    ? { icon: "i-lucide-monitor-check", tip: "TV is on: turn off" }
    : { icon: "i-lucide-monitor-off", tip: "TV is off: turn on" };
});

// TODO: handle offline/online events
const onOffline = () => console.log("isoffline");

onMounted(async () => {
  window.addEventListener("offline", onOffline);
  try {
    tvState.value = await onGetTvState();
  } catch (error) {
    console.warn("TV state unavailable", error);
    tvState.value = null;
  }
});
onUnmounted(() => window.removeEventListener("offline", onOffline));
</script>

<template>
  <UTooltip v-if="tvState !== undefined" :text="button.tip">
    <UButton
      :icon="button.icon"
      :color="tvState ? 'primary' : 'neutral'"
      variant="ghost"
      :aria-label="button.tip"
      @click="toggleTv"
    />
  </UTooltip>
</template>

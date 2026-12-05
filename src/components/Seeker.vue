<script setup lang="ts">
import { computed } from "vue";

// A range input shaded as played | seekable | not seekable yet. Values past
// seekableMax snap back to it; the parent does the actual seeking.
const props = defineProps<{
  value: number;
  max: number;
  seekableMax: number;
}>();
const emit = defineEmits<{ seek: [time: number] }>();

const percentOfMax = (seconds: number) =>
  props.max ? `${Math.min(100, (seconds / props.max) * 100)}%` : "0%";
const fill = computed(() => ({
  "--played": percentOfMax(props.value),
  "--seekable": percentOfMax(props.seekableMax),
}));

const onInput = (e: Event) => {
  const input = e.target as HTMLInputElement;
  const time = Math.min(+input.value, props.seekableMax);
  if (time !== +input.value) input.value = String(time);
  emit("seek", time);
};
</script>

<template>
  <input
    class="seeker"
    type="range"
    :value="value"
    min="0"
    step="0.1"
    :max="max"
    :style="fill"
    :disabled="seekableMax <= 0"
    title="Shaded: queued, not seekable yet"
    @input="onInput"
  />
</template>

<style scoped>
.seeker {
  flex-grow: 1;
  height: 6px;
  border-radius: 3px;
  appearance: none;
  -webkit-appearance: none;
  background: linear-gradient(
    to right,
    var(--primary) 0 var(--played),
    color-mix(in srgb, var(--primary) 45%, transparent) 0 var(--seekable),
    color-mix(in srgb, var(--primary) 15%, transparent) 0
  );
  cursor: pointer;

  &:disabled {
    cursor: default;
  }
}
.seeker::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--primary);
}
.seeker::-moz-range-thumb {
  width: 14px;
  height: 14px;
  border: none;
  border-radius: 50%;
  background: var(--primary);
}
.seeker:disabled::-webkit-slider-thumb {
  visibility: hidden;
}
.seeker:disabled::-moz-range-thumb {
  visibility: hidden;
}
</style>

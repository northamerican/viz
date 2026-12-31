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
  --track: var(--ui-text);
  height: 6px;
  border-radius: 999px;
  appearance: none;
  -webkit-appearance: none;
  background: linear-gradient(
    to right,
    var(--ui-primary) 0 var(--played),
    color-mix(in oklab, var(--track) 35%, transparent) 0 var(--seekable),
    color-mix(in oklab, var(--track) 12%, transparent) 0
  );
  cursor: pointer;
  outline: none;

  &:disabled {
    cursor: default;
  }
}
.seeker::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--ui-primary);
  box-shadow: 0 0 0 3px var(--ui-bg);
  transition: transform 0.15s;
}
.seeker:hover::-webkit-slider-thumb,
.seeker:focus-visible::-webkit-slider-thumb {
  transform: scale(1.2);
}
.seeker::-moz-range-thumb {
  width: 14px;
  height: 14px;
  border: none;
  border-radius: 50%;
  background: var(--ui-primary);
  box-shadow: 0 0 0 3px var(--ui-bg);
}
.seeker:focus-visible {
  box-shadow:
    0 0 0 2px var(--ui-bg),
    0 0 0 4px var(--ui-primary);
}
/* Touch screens: a thicker track and a thumb big enough for a finger. */
@media (pointer: coarse) {
  .seeker {
    height: 8px;
  }
  .seeker::-webkit-slider-thumb {
    width: 24px;
    height: 24px;
  }
  .seeker::-moz-range-thumb {
    width: 24px;
    height: 24px;
  }
}
.seeker:disabled::-webkit-slider-thumb {
  visibility: hidden;
}
.seeker:disabled::-moz-range-thumb {
  visibility: hidden;
}
</style>

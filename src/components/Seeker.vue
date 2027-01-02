<script setup lang="ts">
import { computed } from "vue";

// A range input shaded as played | rest. Dragging emits `preview` with each
// value; releasing emits `seek`. The parent does the previewing and seeking.
const props = defineProps<{
  value: number;
  max: number;
  disabled: boolean;
}>();
const emit = defineEmits<{ preview: [time: number]; seek: [time: number] }>();

const fill = computed(() => ({
  "--played": props.max
    ? `${Math.min(100, (props.value / props.max) * 100)}%`
    : "0%",
}));

const timeOf = (e: Event) => +(e.target as HTMLInputElement).value;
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
    :disabled="disabled"
    @input="emit('preview', timeOf($event))"
    @change="emit('seek', timeOf($event))"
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
    color-mix(in oklab, var(--track) 35%, transparent) 0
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

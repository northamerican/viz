<script setup lang="ts">
import { computed } from "vue";
import type { DropdownMenuItem, ButtonProps } from "@nuxt/ui";

/** Menu entries, in order. An entry without a label is a separator. */
type Options = Partial<{
  action: () => void;
  label: string;
  icon: string;
  disabled: boolean;
  color: DropdownMenuItem["color"];
}>[];

const props = withDefaults(
  defineProps<{
    options: Options;
    /** The menu's button. Defaults to a small "…" icon button. */
    trigger?: ButtonProps;
  }>(),
  { trigger: undefined }
);

const items = computed<DropdownMenuItem[]>(() =>
  props.options.map((option) =>
    option.label
      ? {
          label: option.label,
          icon: option.icon,
          disabled: option.disabled,
          color: option.color,
          onSelect: () => option.action?.(),
        }
      : { type: "separator" }
  )
);
</script>

<template>
  <UDropdownMenu :items="items" :content="{ align: 'end' }">
    <UButton
      icon="i-lucide-ellipsis"
      color="neutral"
      variant="ghost"
      size="sm"
      aria-label="Actions"
      v-bind="props.trigger"
    />
  </UDropdownMenu>
</template>

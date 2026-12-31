<script setup lang="ts">
import { ref } from "vue";
import AddLinkForm from "./AddLinkForm.vue";

const props = defineProps<{ queueId?: string }>();
const open = ref(false);
</script>

<template>
  <UPopover v-model:open="open">
    <UTooltip text="Add by link">
      <UButton
        icon="i-lucide-plus"
        color="neutral"
        variant="ghost"
        aria-label="Add by link"
      />
    </UTooltip>
    <template #content>
      <AddLinkForm
        class="w-80 max-w-[calc(100vw-2rem)] p-2"
        :queue-id="props.queueId"
        autofocus
        @added="open = false"
      />
    </template>
  </UPopover>
</template>

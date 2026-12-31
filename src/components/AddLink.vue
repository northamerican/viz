<script setup lang="ts">
import { ref } from "vue";
import { onAddLinkToQueue } from "./AddLink.telefunc";

const props = defineProps<{ queueId?: string }>();
const toast = useToast();
const open = ref(false);
const link = ref("");
const adding = ref(false);

const add = async () => {
  if (!link.value.trim() || adding.value) return;
  adding.value = true;
  try {
    const result = await onAddLinkToQueue(props.queueId, link.value);
    if ("name" in result) {
      toast.add({
        title: "Added to queue",
        description: result.name,
        icon: "i-lucide-list-plus",
      });
      link.value = "";
      open.value = false;
    } else {
      toast.add({
        title: result.error,
        icon: "i-lucide-circle-alert",
        color: "error",
      });
    }
  } catch {
    // The request itself failed (network drop, server restarting).
    toast.add({
      title: "Couldn't reach viz, try again",
      icon: "i-lucide-circle-alert",
      color: "error",
    });
  } finally {
    adding.value = false;
  }
};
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
      <form
        class="flex w-80 max-w-[calc(100vw-2rem)] gap-2 p-2"
        @submit.prevent="add"
      >
        <UInput
          v-model="link"
          class="min-w-0 flex-1"
          placeholder="Paste a YouTube or Spotify link"
          icon="i-lucide-link"
          autofocus
        />
        <UButton type="submit" label="Add" :loading="adding" />
      </form>
    </template>
  </UPopover>
</template>

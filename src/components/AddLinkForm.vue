<script setup lang="ts">
import { ref } from "vue";
import { onAddLinkToQueue } from "./AddLink.telefunc";

// Paste a YouTube video or Spotify track link and add it to a queue (the
// active one if no queueId). Used in the host's popover and the guest page.
const props = defineProps<{ queueId?: string; autofocus?: boolean }>();
const emit = defineEmits<{ added: [] }>();
const toast = useToast();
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
      emit("added");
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
  <form class="flex gap-2" @submit.prevent="add">
    <UInput
      v-model="link"
      class="min-w-0 flex-1"
      placeholder="Paste a YouTube or Spotify link"
      icon="i-lucide-link"
      :autofocus="props.autofocus"
    />
    <UButton type="submit" label="Add" :loading="adding" />
  </form>
</template>

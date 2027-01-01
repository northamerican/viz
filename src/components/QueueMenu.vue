<script setup lang="ts">
import { computed, ref } from "vue";
import type { DropdownMenuItem } from "@nuxt/ui";
import type { Queue } from "Viz";
import { store } from "../store";
import { useStreamRestart } from "../composables/useStreamRestart";
import {
  onCreateQueue,
  onRenameQueue,
  onDuplicateQueue,
  onDeleteQueue,
} from "./Queues.telefunc";

// The queue panel's title: pick which queue to view, and manage queues.
const props = defineProps<{ queue: Queue; queues: Queue[] }>();

const toast = useToast();
const { endSession } = useStreamRestart();

const failToast = (error: unknown) =>
  toast.add({
    title: error instanceof Error ? error.message : "Something went wrong",
    icon: "i-lucide-circle-alert",
    color: "error",
  });

const view = (queueId: string) => (store.view.queueId = queueId);

const createQueue = async () => {
  try {
    view(await onCreateQueue());
  } catch (error) {
    failToast(error);
  }
};

const duplicateQueue = async () => {
  try {
    view(await onDuplicateQueue(props.queue.id));
  } catch (error) {
    failToast(error);
  }
};

const renameOpen = ref(false);
const renameName = ref("");
const renaming = ref(false);

const openRename = () => {
  renameName.value = props.queue.name;
  renameOpen.value = true;
};

const saveRename = async () => {
  const name = renameName.value.trim();
  if (!name || renaming.value) return;
  renaming.value = true;
  try {
    await onRenameQueue(props.queue.id, name);
    renameOpen.value = false;
  } catch (error) {
    failToast(error);
  } finally {
    renaming.value = false;
  }
};

const deleteOpen = ref(false);
const deleting = ref(false);
// The playing queue can only go once another one is playing.
const deleteBlocked = computed(
  () => props.queue.active && props.queues.length > 1
);

const confirmDelete = async () => {
  if (deleting.value) return;
  deleting.value = true;
  try {
    const wasViewed = store.view.queueId === props.queue.id;
    const summary = await onDeleteQueue(props.queue.id);
    deleteOpen.value = false;
    // A summary means the only queue was replaced by a fresh, empty one.
    if (summary) await endSession(summary);
    if (wasViewed) store.view.queueId = null;
  } catch (error) {
    failToast(error);
  } finally {
    deleting.value = false;
  }
};

const items = computed<DropdownMenuItem[][]>(() => [
  props.queues.map((queue) => ({
    label: queue.name,
    type: "checkbox" as const,
    checked: queue.id === props.queue.id,
    slot: queue.active ? "playing" : undefined,
    onSelect: () => view(queue.id),
  })),
  [
    { label: "New queue", icon: "i-lucide-plus", onSelect: createQueue },
    { label: "Rename…", icon: "i-lucide-pencil", onSelect: openRename },
    { label: "Duplicate", icon: "i-lucide-copy", onSelect: duplicateQueue },
    {
      label: "Delete…",
      icon: "i-lucide-trash-2",
      color: "error" as const,
      disabled: deleteBlocked.value,
      slot: "delete",
      onSelect: () => (deleteOpen.value = true),
    },
  ],
]);
</script>

<template>
  <UDropdownMenu :items="items" :content="{ align: 'start' }">
    <UButton
      color="neutral"
      variant="ghost"
      trailing-icon="i-lucide-chevron-down"
      class="-ml-2.5 max-w-full px-2.5 py-1 text-base font-semibold"
      :ui="{ label: 'truncate' }"
      :label="props.queue.name"
      aria-label="Queues"
    />
    <template #playing-trailing>
      <UBadge label="Playing" color="primary" variant="soft" size="sm" />
    </template>
    <template #delete-label>
      <UTooltip text="Play another queue first" :disabled="!deleteBlocked">
        <span>Delete…</span>
      </UTooltip>
    </template>
  </UDropdownMenu>

  <UModal
    v-model:open="renameOpen"
    title="Rename queue"
    :dismissible="!renaming"
  >
    <template #body>
      <UInput
        v-model="renameName"
        class="w-full"
        autofocus
        aria-label="Queue name"
        @keydown.enter="saveRename"
      />
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton
          label="Cancel"
          color="neutral"
          variant="ghost"
          :disabled="renaming"
          @click="renameOpen = false"
        />
        <UButton
          label="Save"
          :loading="renaming"
          :disabled="!renameName.trim()"
          @click="saveRename"
        />
      </div>
    </template>
  </UModal>

  <UModal
    v-model:open="deleteOpen"
    title="Delete queue?"
    :description="`This deletes “${props.queue.name}” and its songs. It can't be undone.`"
    :dismissible="!deleting"
  >
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton
          label="Cancel"
          color="neutral"
          variant="ghost"
          :disabled="deleting"
          @click="deleteOpen = false"
        />
        <UButton
          label="Delete queue"
          icon="i-lucide-trash-2"
          color="error"
          :loading="deleting"
          @click="confirmDelete"
        />
      </div>
    </template>
  </UModal>
</template>

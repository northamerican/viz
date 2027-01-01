<script setup lang="ts">
import { ref, watch } from "vue";
import {
  displayAspectRatios,
  maxQualityOptions,
  receiverAspectRatios,
  widescreenFitOptions,
} from "../consts";
import { store } from "../store";
import type { VizSettings } from "../types/VizStore";
import {
  onDeleteVideos,
  onGetVideosSize,
  onSaveSettings,
} from "./Settings.telefunc";

const open = defineModel<boolean>("open", { default: false });
const toast = useToast();

const update = <K extends keyof VizSettings>(key: K, value: VizSettings[K]) => {
  store.settings[key] = value;
  onSaveSettings(store.settings);
};

// Deleting every video is two clicks: the first arms the button.
const confirmingDelete = ref(false);
const deleting = ref(false);
watch(open, () => (confirmingDelete.value = false));

// Disk used by downloaded videos, refreshed each time settings open.
const videosSize = ref<number | null>(null);
const refreshVideosSize = async () => {
  try {
    videosSize.value = await onGetVideosSize();
  } catch (error) {
    console.error(error);
    videosSize.value = null;
  }
};
watch(open, (isOpen) => isOpen && refreshVideosSize(), { immediate: true });

const formatBytes = (bytes: number) => {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(unit > 1 && value < 100 ? 1 : 0)} ${units[unit]}`;
};

const deleteVideos = async () => {
  if (!confirmingDelete.value) {
    confirmingDelete.value = true;
    return;
  }
  deleting.value = true;
  try {
    await onDeleteVideos();
    // The server also turned off downloads.
    await store.updateSettings();
    toast.add({
      title: "Videos deleted",
      icon: "i-lucide-trash-2",
      color: "success",
    });
  } catch (error) {
    console.error(error);
    toast.add({
      title: "Couldn't delete videos",
      icon: "i-lucide-circle-alert",
      color: "error",
    });
  } finally {
    deleting.value = false;
    confirmingDelete.value = false;
    refreshVideosSize();
  }
};
</script>

<template>
  <UModal
    v-model:open="open"
    title="Settings"
    description="Changes are saved as you make them."
    :ui="{ content: 'sm:max-w-lg' }"
  >
    <template #body>
      <div class="flex flex-col gap-6">
        <section class="flex flex-col gap-4">
          <h3 class="text-xs font-semibold tracking-wide text-muted uppercase">
            Downloads
          </h3>
          <UFormField
            label="Download queue items"
            description="Fetch and encode videos as tracks are queued."
            orientation="horizontal"
          >
            <USwitch
              :model-value="!!store.settings.downloadQueueItems"
              @update:model-value="update('downloadQueueItems', $event)"
            />
          </UFormField>
          <UFormField
            label="Maximum video quality"
            orientation="horizontal"
            :ui="{ container: 'w-36' }"
          >
            <USelect
              :model-value="store.settings.maxQuality"
              :items="maxQualityOptions"
              class="w-full"
              @update:model-value="
                update('maxQuality', $event as VizSettings['maxQuality'])
              "
            />
          </UFormField>
        </section>

        <USeparator />

        <section class="flex flex-col gap-4">
          <h3 class="text-xs font-semibold tracking-wide text-muted uppercase">
            Picture
          </h3>
          <UFormField
            label="Receiver aspect ratio"
            description="What the AirPlay receiver outputs."
            orientation="horizontal"
            :ui="{ container: 'w-36' }"
          >
            <USelect
              :model-value="store.settings.receiverAspectRatio"
              :items="receiverAspectRatios"
              class="w-full"
              @update:model-value="update('receiverAspectRatio', $event)"
            />
          </UFormField>
          <UFormField
            label="Display aspect ratio"
            description="The shape of the screen it's shown on."
            orientation="horizontal"
            :ui="{ container: 'w-36' }"
          >
            <USelect
              :model-value="store.settings.displayAspectRatio"
              :items="displayAspectRatios"
              class="w-full"
              @update:model-value="update('displayAspectRatio', $event)"
            />
          </UFormField>
          <UFormField
            label="Widescreen fit"
            description="How videos wider than the display are fit."
            orientation="horizontal"
            :ui="{ container: 'w-36' }"
          >
            <USelect
              :model-value="store.settings.widescreenFit"
              :items="widescreenFitOptions"
              class="w-full"
              @update:model-value="update('widescreenFit', $event)"
            />
          </UFormField>
        </section>

        <USeparator />

        <section class="flex items-center justify-between gap-4">
          <div>
            <h3 class="text-sm font-medium">Delete videos</h3>
            <p class="text-sm text-muted">
              Removes every downloaded video and turns downloads off.
            </p>
            <p v-if="videosSize !== null" class="mt-1 text-sm">
              {{ formatBytes(videosSize) }} on disk
            </p>
          </div>
          <UButton
            :label="confirmingDelete ? 'Confirm delete' : 'Delete videos'"
            icon="i-lucide-trash-2"
            color="error"
            :variant="confirmingDelete ? 'solid' : 'soft'"
            :loading="deleting"
            class="flex-none"
            @click="deleteVideos"
          />
        </section>
      </div>
    </template>
  </UModal>
</template>

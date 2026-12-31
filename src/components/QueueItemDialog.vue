<script setup lang="ts">
import type { QueueItem } from "Viz";
import { computed, ref, watch } from "vue";
import YouTubeVideoEmbed from "./YouTubeVideoEmbed.vue";
import { onReplaceQueueItemVideo } from "./QueueItemDialog.telefunc";
import { trackArtistsJoin } from "../helpers";
import { dialogAlternateVideoCount, hlsPath } from "../consts";

const props = defineProps<{ item: QueueItem; onClose: () => void }>();
const toast = useToast();

// Keeps showing the last item while the modal animates closed.
const shown = ref<QueueItem | null>(props.item);
watch(
  () => props.item,
  (item) => {
    if (item) shown.value = item;
  }
);

const alternateVideos = computed(() =>
  shown.value?.video?.alternateVideos?.slice(0, dialogAlternateVideoCount)
);

const replaceVideo = (
  alternateVideo: NonNullable<typeof alternateVideos.value>[number]
) => {
  onReplaceQueueItemVideo(shown.value, alternateVideo);
  toast.add({
    title: "Video replaced",
    description: alternateVideo.name,
    icon: "i-lucide-replace",
  });
  props.onClose();
};
</script>

<template>
  <UModal
    :open="!!props.item"
    :title="shown?.track.name"
    :description="shown ? trackArtistsJoin(shown.track.artists) : undefined"
    :ui="{ content: 'sm:max-w-3xl', body: 'flex flex-col gap-6' }"
    @update:open="(open) => !open && props.onClose()"
  >
    <template v-if="shown" #body>
      <video
        class="block aspect-video w-full rounded-lg bg-black"
        :src="`${hlsPath}/${shown.videoId}/${shown.videoId}.mp4`"
        :poster="shown.video?.thumbnail?.url"
        controls
        playsinline
      />
      <section v-if="alternateVideos?.length" class="flex flex-col gap-3">
        <h3 class="text-xs font-semibold tracking-wide text-muted uppercase">
          Alternate videos
        </h3>
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div
            v-for="alternateVideo in alternateVideos"
            :key="alternateVideo.id"
            class="flex flex-col gap-2 rounded-lg p-2 ring ring-default"
          >
            <div class="overflow-hidden rounded-md">
              <YouTubeVideoEmbed :alternate-video="alternateVideo" />
            </div>
            <div class="flex items-start gap-2">
              <div class="min-w-0 flex-1">
                <p
                  class="line-clamp-2 text-sm font-medium"
                  :title="alternateVideo.name"
                  v-text="alternateVideo.name"
                />
                <p
                  class="truncate text-xs text-muted"
                  v-text="alternateVideo.author"
                />
              </div>
              <UButton
                label="Use video"
                icon="i-lucide-check"
                size="sm"
                color="neutral"
                variant="outline"
                class="flex-none"
                @click="replaceVideo(alternateVideo)"
              />
            </div>
          </div>
        </div>
      </section>
    </template>
  </UModal>
</template>

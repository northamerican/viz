<script setup lang="ts">
import { ref, watch } from "vue";
import { onAddLinkToQueue } from "./AddLink.telefunc";
import { onSearchVideos } from "./VideoSearch.telefunc";
import { parseMediaLink } from "../mediaLink";
import { formatDuration } from "../helpers";
import type { VideoResult } from "../videoSearch";
import { guestToken } from "../guestToken";
import VideoPreview from "./VideoPreview.vue";

// Search YouTube, or paste a YouTube video or Spotify track link, and add it
// to a queue (the active one if no queueId). Used in the host's popover and
// the guest page (guest: adds as this guest, so they can remove it later).
const props = defineProps<{
  queueId?: string;
  autofocus?: boolean;
  guest?: boolean;
}>();
const emit = defineEmits<{ added: [itemId: string] }>();
const toast = useToast();
const text = ref("");
const busy = ref(false);
const searching = ref(false);
const addingId = ref<string | null>(null);
const results = ref<VideoResult[] | null>(null);
// The search result being previewed, if any.
const previewing = ref<VideoResult | null>(null);
// Only the latest search may show its results.
let searchRequest = 0;

const failToast = (title: string) =>
  toast.add({ title, icon: "i-lucide-circle-alert", color: "error" });

watch(text, (value) => {
  if (!value.trim()) {
    searchRequest++;
    results.value = null;
    searching.value = false;
  }
});

// Resolves whether the link was added.
const addLink = async (link: string, id: string | null = null) => {
  if (busy.value) return false;
  busy.value = true;
  addingId.value = id;
  try {
    const result = await onAddLinkToQueue(
      props.queueId,
      link,
      props.guest ? guestToken() : undefined
    );
    if ("name" in result) {
      toast.add({
        title: "Added to queue",
        description: result.name,
        icon: "i-lucide-list-plus",
      });
      text.value = "";
      emit("added", result.itemId);
      return true;
    }
    failToast(result.error);
  } catch {
    // The request itself failed (network drop, server restarting).
    failToast("Couldn't reach viz, try again");
  } finally {
    busy.value = false;
    addingId.value = null;
  }
  return false;
};

const addVideo = (video: VideoResult) =>
  addLink(`https://youtu.be/${video.id}`, video.id);

const addPreviewed = async (video: VideoResult) => {
  if (await addVideo(video)) previewing.value = null;
};

const search = async (words: string) => {
  const request = ++searchRequest;
  searching.value = true;
  // A failed search mustn't leave the previous search's results to tap.
  results.value = null;
  try {
    const result = await onSearchVideos(words);
    if (request !== searchRequest) return;
    if ("results" in result) results.value = result.results;
    else failToast(result.error);
  } catch {
    if (request === searchRequest) failToast("Couldn't reach viz, try again");
  } finally {
    if (request === searchRequest) searching.value = false;
  }
};

const submit = () => {
  const value = text.value.trim();
  if (!value || busy.value) return;
  if (parseMediaLink(value)) addLink(value);
  else {
    // Drop the phone keyboard so it doesn't cover the results.
    (document.activeElement as HTMLElement | null)?.blur();
    search(value);
  }
};
</script>

<template>
  <div class="flex flex-col gap-2">
    <form class="flex gap-2" @submit.prevent="submit">
      <UInput
        v-model="text"
        class="min-w-0 flex-1"
        placeholder="Search YouTube or paste a link"
        icon="i-lucide-search"
        enterkeyhint="search"
        :autofocus="props.autofocus"
        :loading="searching"
      />
      <UButton
        type="submit"
        :label="parseMediaLink(text) ? 'Add' : 'Search'"
        :loading="busy && !addingId"
      />
    </form>

    <ul
      v-if="results"
      class="flex max-h-[60vh] flex-col gap-1 overflow-y-auto"
      aria-label="Search results"
    >
      <li
        v-for="video in results"
        :key="video.id"
        class="flex items-center gap-1 rounded-md p-1 hover:bg-elevated"
      >
        <!-- The thumbnail previews; the rest of the row adds. -->
        <button
          type="button"
          class="preview relative w-24 flex-none overflow-hidden rounded"
          :aria-label="`Preview ${video.title}`"
          @click="previewing = video"
        >
          <img
            :src="video.thumbnail"
            alt=""
            loading="lazy"
            class="block aspect-video w-full object-cover"
          />
          <span
            class="absolute inset-0 flex items-center justify-center bg-black/25"
          >
            <span
              class="flex size-7 items-center justify-center rounded-full bg-black/60 text-white"
            >
              <UIcon name="i-lucide-play" class="ml-0.5 size-4" />
            </span>
          </span>
        </button>
        <button
          type="button"
          class="flex min-w-0 flex-1 items-center gap-3 self-stretch pl-2 text-left disabled:opacity-50"
          :disabled="busy"
          @click="addVideo(video)"
        >
          <span class="flex min-w-0 flex-1 flex-col">
            <span
              class="line-clamp-2 text-sm font-medium"
              v-text="video.title"
            />
            <span class="truncate text-xs text-muted">
              {{ video.channel }} · {{ formatDuration(video.duration) }}
            </span>
          </span>
          <UIcon
            :name="
              addingId === video.id
                ? 'i-lucide-loader-circle'
                : 'i-lucide-list-plus'
            "
            class="size-5 flex-none text-dimmed"
            :class="{ 'animate-spin': addingId === video.id }"
          />
        </button>
      </li>
      <li v-if="!results.length" class="px-1 py-2 text-sm text-muted">
        No videos found.
      </li>
    </ul>
    <VideoPreview
      :video="previewing"
      :adding="!!previewing && addingId === previewing.id"
      @close="previewing = null"
      @add="addPreviewed"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import UDrawer from "@nuxt/ui/components/Drawer.vue";
import UModal from "@nuxt/ui/components/Modal.vue";
import { formatDuration } from "../helpers";
import { previewEmbedUrls, type VideoResult } from "../videoSearch";
import { onGetLocalName } from "./VideoSearch.telefunc";

// A search result played from YouTube (the guest's phone can't play viz's
// downloads), with a button to add it. A sheet from the bottom on phones, a
// dialog on wider screens. Closing it removes the player, which stops it.
const props = defineProps<{ video: VideoResult | null; adding: boolean }>();
const emit = defineEmits<{ close: []; add: [video: VideoResult] }>();

const phoneQuery = window.matchMedia("(max-width: 639px)");
const isPhone = ref(phoneQuery.matches);
const onPhoneChange = (e: MediaQueryListEvent) => (isPhone.value = e.matches);
phoneQuery.addEventListener("change", onPhoneChange);
onBeforeUnmount(() => phoneQuery.removeEventListener("change", onPhoneChange));

// The player is public/embed.html, under a hostname YouTube accepts (see
// previewEmbedUrls). Each address gets a few seconds to say it's up; then the
// next is tried. If none answers, or YouTube won't play the video, the
// preview says so (Watch on YouTube still works).
const addressWait = 5000;
const localName = onGetLocalName().catch((): null => null);
const frame = ref<HTMLIFrameElement | null>(null);
const urls = ref<string[]>([]);
const attempt = ref(0);
const state = ref<"loading" | "ready" | "failed">("loading");
let timer: ReturnType<typeof setTimeout> | undefined;

const tryAddress = (index: number) => {
  clearTimeout(timer);
  attempt.value = index;
  if (index >= urls.value.length) {
    state.value = "failed";
    return;
  }
  timer = setTimeout(() => tryAddress(index + 1), addressWait);
};

watch(
  () => props.video?.id,
  async (id) => {
    clearTimeout(timer);
    state.value = "loading";
    urls.value = [];
    if (!id) return;
    const found = previewEmbedUrls(location.href, await localName, id);
    if (props.video?.id !== id) return;
    urls.value = found;
    tryAddress(0);
  },
  { immediate: true }
);

const onMessage = (e: MessageEvent) => {
  if (e.source !== frame.value?.contentWindow) return;
  if (e.data?.type !== "viz-embed") return;
  clearTimeout(timer);
  state.value = e.data.state === "ready" ? "ready" : "failed";
};
window.addEventListener("message", onMessage);
onBeforeUnmount(() => {
  window.removeEventListener("message", onMessage);
  clearTimeout(timer);
});

const embedUrl = computed(() =>
  state.value === "failed" ? undefined : urls.value[attempt.value]
);
const watchUrl = computed(
  () => props.video && `https://www.youtube.com/watch?v=${props.video.id}`
);
const onOpen = (open: boolean) => !open && emit("close");
</script>

<template>
  <component
    :is="isPhone ? UDrawer : UModal"
    :open="!!props.video"
    :title="props.video?.title"
    :description="
      props.video
        ? `${props.video.channel} · ${formatDuration(props.video.duration)}`
        : undefined
    "
    :ui="
      isPhone
        ? { body: 'flex flex-col gap-4' }
        : { content: 'sm:max-w-2xl', body: 'flex flex-col gap-4' }
    "
    @update:open="onOpen"
  >
    <template v-if="props.video" #body>
      <div
        class="relative aspect-video w-full overflow-hidden rounded-lg bg-black"
      >
        <iframe
          v-if="embedUrl"
          ref="frame"
          :key="embedUrl"
          :src="embedUrl"
          class="block size-full"
          :class="{ invisible: state !== 'ready' }"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowfullscreen
          title="Video preview"
        />
        <div
          v-if="state !== 'ready'"
          class="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-sm text-muted"
        >
          <img
            :src="props.video.thumbnail"
            alt=""
            class="absolute inset-0 size-full object-cover opacity-40"
          />
          <UIcon
            :name="
              state === 'failed'
                ? 'i-lucide-circle-slash'
                : 'i-lucide-loader-circle'
            "
            class="relative size-7 text-white"
            :class="{ 'animate-spin': state === 'loading' }"
          />
          <span v-if="state === 'failed'" class="relative text-white">
            This video can't be previewed here
          </span>
        </div>
      </div>
      <div class="flex flex-col gap-2 sm:flex-row-reverse sm:items-center">
        <UButton
          label="Add to queue"
          icon="i-lucide-list-plus"
          size="xl"
          block
          class="sm:w-auto"
          :loading="props.adding"
          @click="emit('add', props.video)"
        />
        <!-- For videos whose owners turned embedding off. -->
        <UButton
          label="Watch on YouTube"
          icon="i-lucide-external-link"
          color="neutral"
          variant="ghost"
          block
          class="sm:mr-auto sm:w-auto"
          :to="watchUrl!"
          target="_blank"
        />
      </div>
    </template>
  </component>
</template>

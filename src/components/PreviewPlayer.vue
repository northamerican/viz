<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { store } from "../store";
import { previewPath } from "../consts";
import { encodedDuration, isAirable, previewTime } from "../queuePoint";
import { trackArtistsJoin, videoThumbnailUrl } from "../helpers";

// Muted frames from the queue's finished preview playlist, shown over the
// player box while a drag sets store.previewPoint. The TV is not touched.
const props = defineProps<{
  /** CSS width of the receiver's frame box, before the display squash. */
  width: string;
  /** Horizontal squash from the receiver's ratio to the display's. */
  squash: number;
}>();

const video = ref<HTMLVideoElement | null>(null);

const point = computed(() => store.previewPoint);
const queue = computed(() =>
  store.queues.find(({ id }) => id === point.value?.queueId)
);
const item = computed(() =>
  queue.value?.items.find(({ id }) => id === point.value?.queueItemId)
);
const time = computed(() =>
  queue.value && point.value
    ? previewTime(queue.value.items, point.value)
    : null
);
// The playlist lists airable songs' encoded video, so it changes with these.
const itemsKey = computed(() =>
  (queue.value?.items ?? [])
    .filter(isAirable)
    .map(({ id, video }) => `${id}:${encodedDuration(video)}`)
    .join(",")
);

const thumbnail = computed(() => videoThumbnailUrl(item.value?.video));
const title = computed(() =>
  item.value
    ? {
        name: item.value.track.name,
        artists: trackArtistsJoin(item.value.track.artists),
      }
    : null
);

let loaded: { queueId: string; itemsKey: string } | null = null;
let metadataLoaded = false;
/** A frame at the wanted time is showing (else the thumbnail stands in). */
const showingFrame = ref(false);

const seek = () => {
  const el = video.value;
  if (!el || !metadataLoaded || time.value === null) return;
  if (Math.abs(el.currentTime - time.value) < 0.01) {
    showingFrame.value = el.readyState >= 2;
    return;
  }
  // fastSeek is missing outside Safari, though the DOM types say otherwise.
  if ((el as Partial<HTMLVideoElement>).fastSeek) el.fastSeek(time.value);
  else el.currentTime = time.value;
};

const load = (queueId: string) => {
  const el = video.value;
  if (!el) return;
  loaded = { queueId, itemsKey: itemsKey.value };
  metadataLoaded = false;
  showingFrame.value = false;
  el.src = new URL(`${previewPath}/${queueId}.m3u8`, store.appUrl).href;
  el.load();
};

watch(
  [point, itemsKey, time],
  ([newPoint, , newTime], [oldPoint]) => {
    if (!newPoint) {
      showingFrame.value = false;
      return;
    }
    if (!oldPoint) showingFrame.value = false;
    if (newTime === null) {
      showingFrame.value = false;
      return;
    }
    if (
      loaded?.queueId !== newPoint.queueId ||
      loaded.itemsKey !== itemsKey.value
    )
      load(newPoint.queueId);
    else seek();
  },
  { flush: "post", immediate: true }
);

// A seeked before this load's metadata belongs to a previous load.
const onSeeked = () => {
  if (metadataLoaded) showingFrame.value = true;
};

const onLoadedMetadata = () => {
  metadataLoaded = true;
  seek();
};
</script>

<template>
  <div
    class="pointer-events-none absolute inset-0 overflow-hidden bg-black"
    :class="point ? 'opacity-100' : 'opacity-0'"
    :aria-hidden="!point"
  >
    <video
      ref="video"
      muted
      playsinline
      preload="auto"
      disableremoteplayback
      x-webkit-airplay="deny"
      :style="{
        width: props.width,
        transform: `scaleX(${props.squash})`,
        opacity: showingFrame ? 1 : 0,
      }"
      class="block h-full max-w-none origin-top-left object-contain"
      @loadedmetadata="onLoadedMetadata"
      @seeked="onSeeked"
    />
    <template v-if="point && !showingFrame">
      <img
        v-if="thumbnail"
        :src="thumbnail"
        alt=""
        class="absolute inset-0 size-full object-cover"
      />
      <div
        v-if="title"
        class="absolute inset-x-0 bottom-0 bg-black/55 px-1.5 py-1 text-white"
      >
        <p class="truncate text-xs font-semibold" v-text="title.name" />
        <p class="truncate text-[10px]" v-text="title.artists" />
      </div>
    </template>
  </div>
</template>

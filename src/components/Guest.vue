<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from "vue";
import { store } from "../store";
import { vizEventListener } from "../vizEventListener";
import { usePlayback } from "../composables/usePlayback";
import { formatDuration, nowPlayingText, trackArtistsJoin } from "../helpers";
import { itemProgress, upNext } from "../guestQueue";
import AddLinkForm from "./AddLinkForm.vue";
import ListItem from "./ListItem.vue";

// The page other devices get: what's on the TV, add a song by link, and
// what's coming up. No player and no controls; everything comes from the
// server (the host's playhead, the queue) and updates live.
const { activeQueue, currentQueueItem, currentRange, positionTime } =
  usePlayback();

const nowPlaying = computed(() =>
  nowPlayingText(currentQueueItem.value?.track, currentRange.value?.type)
);
const thumbnail = computed(
  () => currentQueueItem.value?.video?.thumbnail?.url ?? null
);
const progress = computed(() => {
  const item = currentQueueItem.value;
  if (!item || !store.playout) return null;
  return itemProgress(
    store.playout.ranges,
    item.id,
    positionTime.value,
    item.video?.duration ?? 0
  );
});
const progressPercent = computed(() =>
  progress.value?.duration
    ? Math.min(100, (progress.value.elapsed / progress.value.duration) * 100)
    : 0
);
const comingUp = computed(() =>
  activeQueue.value
    ? upNext(
        activeQueue.value.items,
        store.playout?.ranges ?? [],
        currentQueueItem.value?.id ?? null,
        Number.isNaN(positionTime.value) ? null : positionTime.value
      )
    : []
);

const refresh = () => {
  store.updatePlayout();
  store.updateQueues();
  store.updatePlayhead();
};
// Phones sleep: the live connection drops and doesn't replay what it missed,
// so refetch whenever it (re)connects and whenever the page is shown again.
const onVisible = () => {
  if (document.visibilityState === "visible") refresh();
};

onMounted(() => {
  refresh();
  const eventSource = vizEventListener();
  eventSource.addEventListener("open", refresh);
  document.addEventListener("visibilitychange", onVisible);
  onBeforeUnmount(() => {
    eventSource.close();
    document.removeEventListener("visibilitychange", onVisible);
  });
});
</script>

<template>
  <UApp>
    <!-- body doesn't scroll (the host app fills the viewport); this does. -->
    <div class="h-full overflow-y-auto">
      <main class="mx-auto flex max-w-lg flex-col gap-4 p-4">
        <header class="flex items-center justify-between px-1">
          <img src="/android-chrome-192x192.png" alt="viz" class="size-8" />
          <UColorModeButton />
        </header>

        <section
          class="flex items-center gap-4 rounded-xl border border-default bg-elevated/50 p-3"
        >
          <img
            v-if="thumbnail"
            :src="thumbnail"
            alt=""
            class="size-20 flex-none rounded-lg object-cover"
          />
          <div
            v-else
            class="flex size-20 flex-none items-center justify-center rounded-lg bg-accented"
          >
            <UIcon name="i-lucide-tv" class="size-8 text-dimmed" />
          </div>
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <p class="text-xs font-semibold tracking-wide text-muted uppercase">
              On the TV
            </p>
            <template v-if="nowPlaying">
              <p class="truncate font-semibold" v-text="nowPlaying.name" />
              <p
                class="truncate text-sm text-muted"
                v-text="nowPlaying.artists"
              />
            </template>
            <p v-else class="font-semibold text-dimmed">Nothing playing</p>
            <div v-if="progress" class="mt-1 flex items-center gap-2">
              <div class="h-1 flex-1 overflow-hidden rounded-full bg-accented">
                <div
                  class="h-full rounded-full bg-primary"
                  :style="{ width: `${progressPercent}%` }"
                />
              </div>
              <span class="text-xs text-muted tabular-nums">
                {{ formatDuration(progress.elapsed) }} /
                {{ formatDuration(progress.duration) }}
              </span>
            </div>
          </div>
        </section>

        <section class="flex flex-col gap-2">
          <h2 class="px-1 text-sm font-semibold">Add a song</h2>
          <AddLinkForm />
        </section>

        <section class="flex flex-col gap-1">
          <h2
            class="px-1 text-xs font-semibold tracking-wide text-muted uppercase"
          >
            Up next
          </h2>
          <ListItem v-for="item in comingUp" :key="item.id">
            <UIcon name="i-lucide-music" class="size-4 flex-none text-dimmed" />
            <div class="flex min-w-0 flex-1 flex-col">
              <span
                class="truncate text-sm font-medium"
                v-text="item.track.name"
              />
              <span
                class="truncate text-xs text-muted"
                v-text="trackArtistsJoin(item.track.artists)"
              />
            </div>
            <UIcon
              v-if="item.video?.downloading"
              name="i-lucide-loader-circle"
              class="size-4 flex-none animate-spin text-dimmed"
            />
            <span
              v-else-if="!item.video?.downloaded"
              class="flex-none text-xs text-dimmed"
            >
              Getting ready…
            </span>
          </ListItem>
          <p v-if="!comingUp.length" class="px-1 py-3 text-sm text-muted">
            Nothing queued, add a song above.
          </p>
        </section>
      </main>
    </div>
  </UApp>
</template>

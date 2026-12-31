<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { store } from "../store";
import { vizEventListener } from "../vizEventListener";
import { usePlayback } from "../composables/usePlayback";
import {
  formatDuration,
  nowPlayingText,
  trackArtistsJoin,
  videoThumbnailUrl,
} from "../helpers";
import { itemProgress, played, upNext } from "../guestQueue";
import { hostReportMaxAgeMs } from "../playhead";
import AddLinkForm from "./AddLinkForm.vue";
import ListItem from "./ListItem.vue";
import { onGuestPlayPause, onRemoveGuestQueueItem } from "./Guest.telefunc";
import { guestItemIds, guestToken, rememberGuestItem } from "../guestToken";

// The page other devices get: what's on the TV (with play/pause, relayed to
// the host page), add a song by link, and what's played and coming up. No
// player; everything comes from the server (the host's playhead, the queue)
// and updates live.
const { activeQueue, currentQueueItem, currentRange, positionTime } =
  usePlayback();

const nowPlaying = computed(() =>
  nowPlayingText(currentQueueItem.value?.track, currentRange.value?.type)
);
const thumbnail = computed(() =>
  videoThumbnailUrl(currentQueueItem.value?.video)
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
const queueArgs = computed(
  () =>
    [
      activeQueue.value?.items ?? [],
      store.playout?.ranges ?? [],
      currentQueueItem.value?.id ?? null,
      Number.isNaN(positionTime.value) ? null : positionTime.value,
    ] as const
);
const comingUp = computed(() => upNext(...queueArgs.value));

// Played songs stay listed (dimmed), the latest few unless asked for more,
// so Up next isn't pushed off a phone screen.
const playedShown = 3;
const showAllPlayed = ref(false);
const playedSongs = computed(() => played(...queueArgs.value));
const visiblePlayed = computed(() =>
  showAllPlayed.value
    ? playedSongs.value
    : playedSongs.value.slice(-playedShown)
);

// Play/pause goes to the host page, the one driving the TV; there's nothing
// to control while it's closed. Its report (playhead) says which state it's
// in; between a tap and that report, show what was asked for.
const hostPaused = computed(() => {
  const host = store.hostPlayhead;
  if (!host || host.gone || host.sessionId !== store.playout?.sessionId)
    return null;
  const age = host.ageMs + (Date.now() - host.receivedAt);
  return age < hostReportMaxAgeMs ? host.paused : null;
});
const requestedPlay = ref<boolean | null>(null);
let requestTimer: ReturnType<typeof setTimeout> | undefined;
watch(
  () => store.hostPlayhead,
  () => (requestedPlay.value = null)
);
const showPlaying = computed(() =>
  requestedPlay.value !== null
    ? requestedPlay.value
    : hostPaused.value === false
);
const playPause = async () => {
  const play = !showPlaying.value;
  requestedPlay.value = play;
  clearTimeout(requestTimer);
  // The host didn't respond (e.g. the browser blocked play): show the truth.
  requestTimer = setTimeout(() => (requestedPlay.value = null), 5000);
  try {
    await onGuestPlayPause(play);
  } catch {
    requestedPlay.value = null;
    toast.add({
      title: "Couldn't reach viz, try again",
      icon: "i-lucide-circle-alert",
      color: "error",
    });
  }
};

// Songs this guest added can be removed until they start streaming (what's
// streamed is permanent). The server checks both again.
const toast = useToast();
const myItemIds = ref(new Set(guestItemIds()));
const removingId = ref<string | null>(null);
const onAdded = (itemId: string) => {
  rememberGuestItem(itemId);
  myItemIds.value = new Set(guestItemIds());
};
const canRemove = (itemId: string) =>
  myItemIds.value.has(itemId) &&
  !store.playout?.ranges.some(({ queueItemId }) => queueItemId === itemId);
const remove = async (itemId: string, name: string) => {
  if (removingId.value) return;
  removingId.value = itemId;
  try {
    const result = await onRemoveGuestQueueItem(itemId, guestToken());
    if (result) {
      toast.add({
        title: result.error,
        icon: "i-lucide-circle-alert",
        color: "error",
      });
    } else {
      toast.add({
        title: "Removed from queue",
        description: name,
        icon: "i-lucide-list-x",
      });
    }
    store.updateQueues();
  } catch {
    toast.add({
      title: "Couldn't reach viz, try again",
      icon: "i-lucide-circle-alert",
      color: "error",
    });
  } finally {
    removingId.value = null;
  }
};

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
    clearTimeout(requestTimer);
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
        </header>

        <section
          class="flex flex-col gap-3 rounded-xl border border-default bg-elevated/50 p-3"
        >
          <div class="flex items-start gap-3">
            <div
              class="relative aspect-video w-28 flex-none overflow-hidden rounded-lg bg-accented sm:w-36"
            >
              <img
                v-if="thumbnail"
                :src="thumbnail"
                alt=""
                class="size-full object-cover"
              />
              <div v-else class="flex size-full items-center justify-center">
                <UIcon name="i-lucide-tv" class="size-7 text-dimmed" />
              </div>
            </div>
            <div class="flex min-w-0 flex-1 flex-col gap-0.5">
              <p
                class="text-xs font-semibold tracking-wide text-muted uppercase"
              >
                On the TV
              </p>
              <template v-if="nowPlaying">
                <!-- Wraps to two lines before truncating; tap-hold shows all. -->
                <p
                  class="line-clamp-2 leading-snug font-semibold break-words"
                  :title="nowPlaying.name"
                  v-text="nowPlaying.name"
                />
                <p
                  class="truncate text-sm text-muted"
                  v-text="nowPlaying.artists"
                />
              </template>
              <p v-else class="font-semibold text-dimmed">Nothing playing</p>
            </div>
          </div>
          <div class="flex items-center gap-3">
            <UButton
              :icon="showPlaying ? 'i-lucide-pause' : 'i-lucide-play'"
              :aria-label="showPlaying ? 'Pause' : 'Play'"
              size="lg"
              class="flex-none rounded-full"
              :disabled="hostPaused === null"
              @click="playPause"
            />
            <template v-if="progress">
              <div class="h-1 flex-1 overflow-hidden rounded-full bg-accented">
                <div
                  class="h-full rounded-full bg-primary"
                  :style="{ width: `${progressPercent}%` }"
                />
              </div>
              <span class="flex-none text-xs text-muted tabular-nums">
                {{ formatDuration(progress.elapsed) }} /
                {{ formatDuration(progress.duration) }}
              </span>
            </template>
            <span v-else-if="hostPaused === null" class="text-xs text-dimmed">
              The TV isn't playing anything
            </span>
          </div>
        </section>

        <section class="flex flex-col gap-2">
          <h2 class="px-1 text-sm font-semibold">Add a song</h2>
          <AddLinkForm guest @added="onAdded" />
        </section>

        <section v-if="playedSongs.length" class="flex flex-col gap-1">
          <div class="flex items-center justify-between px-1">
            <h2
              class="text-xs font-semibold tracking-wide text-dimmed uppercase"
            >
              Played
            </h2>
            <UButton
              v-if="playedSongs.length > playedShown"
              color="neutral"
              variant="link"
              size="xs"
              class="-my-1"
              :label="
                showAllPlayed ? 'Show fewer' : `Show all ${playedSongs.length}`
              "
              @click="showAllPlayed = !showAllPlayed"
            />
          </div>
          <ListItem
            v-for="item in visiblePlayed"
            :key="item.id"
            class="opacity-50"
          >
            <UIcon name="i-lucide-check" class="size-4 flex-none text-dimmed" />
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
          </ListItem>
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
            <UButton
              v-if="canRemove(item.id)"
              icon="i-lucide-x"
              color="neutral"
              variant="ghost"
              size="sm"
              class="-my-1 -mr-2 flex-none"
              :aria-label="`Remove ${item.track.name}`"
              :loading="removingId === item.id"
              :disabled="!!removingId"
              @click="remove(item.id, item.track.name)"
            />
          </ListItem>
          <p v-if="!comingUp.length" class="px-1 py-3 text-sm text-muted">
            Nothing queued, add a song above.
          </p>
        </section>
      </main>
    </div>
  </UApp>
</template>

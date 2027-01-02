<script setup lang="ts">
import type {
  Queue,
  QueueItem,
  QueuePlaylistReference,
  ItemType,
  PlayoutRange,
} from "Viz";
import ListItem from "./ListItem.vue";
import ActionsMenu from "./ActionsMenu.vue";
import QueueItemDialog from "./QueueItemDialog.vue";
import QueueItemRow from "./QueueItemRow.vue";
import QueueMenu from "./QueueMenu.vue";
import PanelHeader from "./PanelHeader.vue";
import AddLink from "./AddLink.vue";
import { computed, onMounted, ref, watch } from "vue";
import {
  onGetVideo,
  onDownloadVideo,
  onRemoveQueueItem,
  onActivateQueue,
  onUpdateQueueFromPlaylists,
  onDownloadQueue,
  onUpdatePlaylistReference,
  onRemovePlaylistReference,
} from "./Queue.telefunc";
import { store } from "../store";
import players from "../players";
import { playerIcons } from "../playerIcons";
import { onLoadPlaylist } from "./Playlists.telefunc";
import { formatDuration } from "../helpers";
import { usePlayback } from "../composables/usePlayback";
import { useStreamRestart } from "../composables/useStreamRestart";
import { PlayerId } from "../types/VizPlayer";
import { visibleItems } from "../queuePoint";

const { currentQueueItem, currentRange, positionTime, seekableEnd } =
  usePlayback();
const props = defineProps<{ queue: Queue; queues: Queue[] }>();
const { startNewSession } = useStreamRestart();
const toast = useToast();
const queueItemDialogItem = ref<QueueItem>(null);
// A getter, not the value: reading the playhead here would re-render the
// whole queue on every timeupdate; only the playing row should.
const getCurrentTime = () => positionTime.value;

// TODO separate queue items, sources

// Filler runs aren't queue items, but show where they sit in the stream as a
// single row each. afterQueueItemId null = filler before the first video.
const fillerAfter = (queueItemId: string | null): PlayoutRange[] =>
  props.queue.active
    ? (store.playout?.ranges ?? []).filter(
        (range) =>
          range.type === "filler" && range.afterQueueItemId === queueItemId
      )
    : [];
const itemTypeIcon = (type: ItemType) => {
  switch (type) {
    case "interstitial":
      return "i-lucide-clapperboard";
    case "track":
      return "i-lucide-music";
    default:
      return "i-lucide-film";
  }
};

// Crossed-off songs (removed, but still in the live stream) are listed but
// don't count as part of the queue.
const listedItems = computed(() =>
  visibleItems(
    props.queue.items,
    props.queue.active ? (store.playout?.ranges ?? []) : []
  )
);
const keptItems = computed(() =>
  props.queue.items.filter(({ removed }) => !removed)
);

/** "12 tracks · 3 interstitials · 48:10" */
const summary = computed(() => {
  const count = (type: ItemType) =>
    keptItems.value.filter((item) => item.type === type).length;
  const plural = (n: number, word: string) =>
    `${n} ${word}${n === 1 ? "" : "s"}`;
  const duration = keptItems.value.reduce(
    (total, item) => total + (item.video?.duration ?? 0),
    0
  );
  const interstitials = count("interstitial");
  return [
    plural(count("track"), "track"),
    interstitials && plural(interstitials, "interstitial"),
    duration && formatDuration(duration),
  ]
    .filter(Boolean)
    .join(" · ");
});

const getPlaylist = async (
  playerId: PlayerId,
  accountId: string,
  playlistId: string
) => {
  store.view.playlist = null;
  const { playlist } = await onLoadPlaylist(playerId, accountId, playlistId);
  store.view.playlist = playlist;
};

const handlePlaylistUpdatesQueue = async (
  playlistReference: QueuePlaylistReference,
  checked: boolean
) => {
  playlistReference.updatesQueue = checked;
  await onUpdatePlaylistReference(props.queue.id, playlistReference.id, {
    updatesQueue: checked,
  });
  updateQueueFromPlaylist();
};

const removeItem = async (queueItem: QueueItem) => {
  await onRemoveQueueItem(queueItem.id);
};

// Every Play is a new stream session: the player's src changes to its URL.
const starting = ref(false);
const playQueue = async (start: Parameters<typeof onActivateQueue>[1]) => {
  if (starting.value) return;
  starting.value = true;
  try {
    await startNewSession(await onActivateQueue(props.queue.id, start));
  } catch (error) {
    toast.add({
      title: error instanceof Error ? error.message : "Couldn't play the queue",
      icon: "i-lucide-circle-alert",
      color: "error",
    });
  } finally {
    starting.value = false;
  }
};
const playFromStartOptions = [
  {
    action: () => playQueue({ from: "top" }),
    label: "Play from start",
    icon: "i-lucide-skip-back",
  },
];

// Both return right away: downloads run on the server, and progress arrives
// through videos:write / queues:write events.
const downloadVideo = async (queueItem: QueueItem) => {
  const { videoId, url } = await onGetVideo(queueItem);
  if (!videoId) return;
  await onDownloadVideo(videoId, url);
};

const downloadQueue = () => {
  if (store.settings.downloadQueueItems) onDownloadQueue();
};

const updateQueueFromPlaylist = () =>
  onUpdateQueueFromPlaylists(props.queue.id);

const checkingForNewTracks = ref(false);
const checkForNewTracks = async () => {
  checkingForNewTracks.value = true;
  try {
    await updateQueueFromPlaylist();
  } finally {
    checkingForNewTracks.value = false;
  }
};

const openQueueItemDialog = (queueItem: QueueItem) => {
  queueItemDialogItem.value = queueItem;
};

const closeQueueItemDialog = () => {
  queueItemDialogItem.value = null;
};

const queueItemActionsMenuOptions = (queueItem: QueueItem) => [
  {
    action: () => playQueue({ from: "item", queueItemId: queueItem.id }),
    label: "Play from here",
    icon: "i-lucide-play",
    disabled:
      queueItem.removed || !!(queueItem.error || queueItem.video?.error),
  },
  {
    action: () => downloadVideo(queueItem),
    label: "Get Video",
    icon: "i-lucide-download",
    disabled: queueItem.video?.downloaded || queueItem.video?.downloading,
  },
  {
    action: () => openQueueItemDialog(queueItem),
    label: "Get Info",
    icon: "i-lucide-info",
    disabled: !queueItem.video,
  },
  {
    action: () => {
      getPlaylist(
        queueItem.track.player,
        queueItem.accountId,
        queueItem.playlistId
      );
    },
    label: "Go to Playlist",
    icon: "i-lucide-list-music",
    // Items added by link have no playlist.
    disabled: !queueItem.video?.sourceUrl || !queueItem.playlistId,
  },
  {},
  {
    action: () => {
      window.open(queueItem.video.sourceUrl, "_blank");
    },
    label: "Go to YouTube Video",
    icon: "i-simple-icons-youtube",
    disabled: !queueItem.video?.sourceUrl,
  },
  {
    action: () => {
      window.open(queueItem.track.playerUrl, "_blank");
    },
    label: `Go to ${players[queueItem.track.player].name} Song`,
    icon: playerIcons[queueItem.track.player].icon,
  },
  {},
  {
    action: () => removeItem(queueItem),
    label: "Remove from Queue",
    icon: "i-lucide-trash-2",
    color: "error" as const,
  },
];
const playlistActionsMenuOptions = (
  playlistReference: QueuePlaylistReference
) => [
  {
    action: () =>
      onRemovePlaylistReference(props.queue.id, playlistReference.id),
    label: "Remove playlist",
    icon: "i-lucide-trash-2",
    color: "error" as const,
  },
];
onMounted(() => {
  // TODO these could be server events
  // Download queue items when they are added
  watch(() => props.queue.items.length, downloadQueue);
  // Watch for undownloaded queue items, dl recursively
  watch(() => store.settings.downloadQueueItems, downloadQueue, {
    immediate: true,
  });
});
</script>

<template>
  <PanelHeader>
    <template #title>
      <QueueMenu :queue="props.queue" :queues="props.queues" />
    </template>
    <template #description>
      <span class="inline-flex items-center gap-1.5">
        <UBadge
          :label="props.queue.active ? 'Playing' : 'Not playing'"
          :color="props.queue.active ? 'primary' : 'neutral'"
          :variant="props.queue.active ? 'soft' : 'outline'"
          size="sm"
        />
        {{ summary }}
      </span>
    </template>
    <template #trailing>
      <div class="flex flex-none items-center gap-1">
        <AddLink :queue-id="props.queue.id" />
        <UTooltip text="Check for new tracks">
          <UButton
            icon="i-lucide-refresh-cw"
            color="neutral"
            variant="ghost"
            aria-label="Check for new tracks"
            :loading="checkingForNewTracks"
            @click="checkForNewTracks"
          />
        </UTooltip>
        <UButton
          v-if="props.queue.active"
          icon="i-lucide-play"
          label="Play Queue"
          :loading="starting"
          @click="playQueue({ from: 'top' })"
        />
        <template v-else>
          <UButton
            icon="i-lucide-play"
            label="Play"
            :loading="starting"
            @click="playQueue({ from: 'playhead' })"
          />
          <ActionsMenu :options="playFromStartOptions" />
        </template>
      </div>
    </template>
  </PanelHeader>
  <div class="queue-item" v-if="listedItems.length">
    <template v-for="item in [null, ...listedItems]" :key="item?.id ?? 'start'">
      <QueueItemRow
        v-if="item"
        :item="item"
        :icon="itemTypeIcon(item.type)"
        :actions="queueItemActionsMenuOptions(item)"
        :queue-active="props.queue.active"
        :resume-at="
          !props.queue.active && props.queue.playhead?.queueItemId === item.id
            ? props.queue.playhead.time
            : undefined
        "
        :is-current="currentQueueItem === item"
        :get-current-time="getCurrentTime"
        :seekable-end="seekableEnd"
      />
      <ListItem
        v-for="range in fillerAfter(item?.id ?? null)"
        :key="`filler-${range.start}`"
        class="compact standby"
        :class="{ 'text-primary': currentRange === range }"
      >
        <UIcon
          :name="
            currentRange === range ? 'i-lucide-audio-lines' : 'i-lucide-tv'
          "
          class="track-type size-4"
          :class="{ 'text-dimmed': currentRange !== range }"
        />
        <div class="flex min-w-0 flex-1 items-baseline gap-2 text-sm">
          <span class="font-medium">Standby</span>
          <span class="text-xs text-muted tabular-nums">
            {{ formatDuration(range.end - range.start) }}
          </span>
        </div>
      </ListItem>
    </template>

    <div class="mt-4 flex items-center gap-2 px-3 pb-1">
      <h3 class="text-xs font-semibold tracking-wide text-muted uppercase">
        Sources
      </h3>
      <UBadge
        :label="String(props.queue.playlists.length)"
        color="neutral"
        variant="subtle"
        size="sm"
      />
    </div>
    <ListItem
      v-for="playlistReference in props.queue.playlists"
      :key="playlistReference.id"
    >
      <UIcon
        :name="itemTypeIcon(playlistReference.type)"
        class="track-type size-4 text-muted"
      />
      <div class="min-w-0 flex-1">
        <a
          href=""
          class="block truncate font-medium hover:underline"
          @click.prevent="
            getPlaylist(
              playlistReference.player,
              playlistReference.account.id,
              playlistReference.id
            )
          "
          v-text="playlistReference.name"
        />
        <p class="flex items-center gap-1 truncate text-xs text-muted">
          <UIcon
            :name="playerIcons[playlistReference.player].icon"
            class="size-3 flex-none"
            :class="playerIcons[playlistReference.player].class"
          />
          {{ playlistReference.account.displayName }}
        </p>
      </div>
      <USwitch
        :model-value="playlistReference.updatesQueue"
        label="Auto-update"
        size="sm"
        class="flex-none"
        @update:model-value="
          handlePlaylistUpdatesQueue(playlistReference, $event)
        "
      />
      <div class="actions !ml-0">
        <ActionsMenu :options="playlistActionsMenuOptions(playlistReference)" />
      </div>
    </ListItem>
  </div>
  <UEmpty
    v-else
    icon="i-lucide-list-music"
    title="Queue is empty"
    description="Add a playlist or tracks from your library."
    variant="naked"
    size="sm"
  />
  <QueueItemDialog
    :item="queueItemDialogItem"
    :on-close="closeQueueItemDialog"
  />
</template>

<style scoped>
.queue-item {
  cursor: default;
}

/* Like queue item rows: dragging across them scrubs, not selects text. */
.standby {
  user-select: none;
  -webkit-user-select: none;
}

/* Fixed width so swapping the type icon for the playing one doesn't shift
   the text. */
.track-type {
  flex: none;
  width: 1.25rem;
}
</style>

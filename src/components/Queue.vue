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
import PanelHeader from "./PanelHeader.vue";
import AddLink from "./AddLink.vue";
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import {
  onGetVideo,
  onDownloadVideo,
  onRemoveQueueItem,
  onActivateQueue,
  onUpdateQueueFromPlaylists,
  onDownloadQueue,
  onClearQueue,
  onUpdatePlaylistReference,
  onRemovePlaylistReference,
} from "./Queue.telefunc";
import { store } from "../store";
import players from "../players";
import { playerIcons } from "../playerIcons";
import { onLoadPlaylist } from "./Playlists.telefunc";
import { newTracksInterval } from "../consts";
import { formatDuration } from "../helpers";
import { usePlayback } from "../composables/usePlayback";
import { isRemote, sendControl } from "../tvControl";
import { restartStream, stopStream } from "../player";
import { PlayerId } from "../types/VizPlayer";

const { currentQueueItem, currentRange, positionTime, seekableEnd } =
  usePlayback();
const props = defineProps<{ queue: Queue; queues?: Queue[] }>();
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

/** "12 tracks · 3 interstitials · 48:10" */
const summary = computed(() => {
  const count = (type: ItemType) =>
    props.queue.items.filter((item) => item.type === type).length;
  const plural = (n: number, word: string) =>
    `${n} ${word}${n === 1 ? "" : "s"}`;
  const duration = props.queue.items.reduce(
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

const playQueue = async () => {
  // New stream session: the player's src changes to the new session's URL.
  store.playout = await onActivateQueue(props.queue.id, {
    from: "top",
  });
  if (isRemote) {
    sendControl({ action: "restart" });
    return;
  }
  await nextTick();
  restartStream(store.videoEl);
};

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

const clearConfirmOpen = ref(false);
const clearing = ref(false);

const confirmClearQueue = async () => {
  clearing.value = true;
  try {
    await clearQueue();
  } finally {
    clearing.value = false;
    clearConfirmOpen.value = false;
  }
};

const clearQueue = async () => {
  const { videoEl } = store;
  store.playout = await onClearQueue(props.queue.id);
  if (isRemote) {
    sendControl({ action: "stop" });
    return;
  }
  await nextTick();
  stopStream(videoEl);
};

const updateQueueFromPlaylist = () =>
  onUpdateQueueFromPlaylists(props.queue.id);

let newTracksTimer: ReturnType<typeof setInterval> | undefined;
const scheduleNewTracksCheck = () => {
  clearInterval(newTracksTimer);
  newTracksTimer = setInterval(updateQueueFromPlaylist, newTracksInterval);
};

const checkingForNewTracks = ref(false);
const checkForNewTracks = async () => {
  checkingForNewTracks.value = true;
  // Restart the timer so the next automatic check is a full interval away.
  scheduleNewTracksCheck();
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

  // Update queue items from playlist at regular interval
  scheduleNewTracksCheck();
});
// Otherwise every remount (hot reload, switching queues) stacks another
// poller that runs until the tab closes, each one spending API quota.
onUnmounted(() => clearInterval(newTracksTimer));
</script>

<template>
  <PanelHeader :title="props.queue.name" :description="summary">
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
          icon="i-lucide-list-x"
          label="Clear"
          aria-label="Clear"
          color="neutral"
          variant="ghost"
          :ui="{ label: 'max-sm:hidden' }"
          @click="clearConfirmOpen = true"
        />
        <UButton icon="i-lucide-play" label="Play Queue" @click="playQueue" />
      </div>
    </template>
  </PanelHeader>
  <div
    v-if="props.queues && props.queues.length > 1"
    class="flex flex-wrap gap-1.5 px-3 pb-2"
  >
    <UBadge
      v-for="q in props.queues"
      :key="q.id"
      :label="q.name"
      :color="q.active ? 'primary' : 'neutral'"
      :variant="q.active ? 'soft' : 'outline'"
    />
  </div>
  <div class="queue-item" v-if="props.queue.items.length">
    <template
      v-for="item in [null, ...props.queue.items]"
      :key="item?.id ?? 'start'"
    >
      <QueueItemRow
        v-if="item"
        :item="item"
        :icon="itemTypeIcon(item.type)"
        :actions="queueItemActionsMenuOptions(item)"
        :queue-active="props.queue.active"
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
  <UModal
    v-model:open="clearConfirmOpen"
    title="Clear queue?"
    :description="`This removes every item and playlist from “${props.queue.name}” and stops playback. It can't be undone.`"
    :dismissible="!clearing"
  >
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton
          label="Cancel"
          color="neutral"
          variant="ghost"
          :disabled="clearing"
          @click="clearConfirmOpen = false"
        />
        <UButton
          label="Clear queue"
          icon="i-lucide-list-x"
          color="error"
          :loading="clearing"
          @click="confirmClearQueue"
        />
      </div>
    </template>
  </UModal>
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

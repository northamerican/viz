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
import { nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import {
  onGetVideo,
  onDownloadVideo,
  onRemoveQueueItem,
  onPlayQueue,
  onUpdateQueueFromPlaylists,
  onDownloadQueue,
  onClearQueue,
  onUpdatePlaylistReference,
  onRemovePlaylistReference,
} from "./Queue.telefunc";
import { store } from "../store";
import players from "../players";
import { onLoadPlaylist } from "./Playlists.telefunc";
import { newTracksInterval } from "../consts";
import { formatDuration } from "../helpers";
import { usePlayback } from "../composables/usePlayback";
import { PlayerId } from "../types/VizPlayer";

const { currentQueueItem, currentRange, currentVideoTime, seekableEnd } =
  usePlayback();
const props = defineProps<{ queue: Queue }>();
const queueItemDialogItem = ref<QueueItem>(null);
// A getter, not the value: reading the playhead here would re-render the
// whole queue on every timeupdate; only the playing row should.
const getCurrentTime = () => currentVideoTime.value;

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
      return "🎬";
    case "track":
      return "🎵";
    default:
      return "";
  }
};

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
  event: Event
) => {
  const checked = (event.target as HTMLInputElement).checked;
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
  store.playout = await onPlayQueue(props.queue.id);
  await nextTick();
  const { videoEl } = store;
  videoEl.load();
  if (videoEl.fastSeek) {
    videoEl.fastSeek(0);
  } else {
    videoEl.currentTime = 0;
  }
  videoEl.play();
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

const clearQueue = async () => {
  const { videoEl } = store;
  store.playout = await onClearQueue(props.queue.id);
  await nextTick();
  videoEl.pause();
  videoEl.load();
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
    disabled: queueItem.video?.downloaded || queueItem.video?.downloading,
  },
  {
    action: () => openQueueItemDialog(queueItem),
    label: "Get Info",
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
    disabled: !queueItem.video?.sourceUrl,
  },
  { action: () => removeItem(queueItem), label: "Remove from Queue" },
  {},
  {
    action: () => {
      window.open(queueItem.video.sourceUrl, "_blank");
    },
    label: "Go to YouTube Video",
    disabled: !queueItem.video?.sourceUrl,
  },
  {
    action: () => {
      window.open(queueItem.track.playerUrl, "_blank");
    },
    label: `Go to ${players[queueItem.track.player].name} Song`,
  },
];
const playlistActionsMenuOptions = (
  playlistReference: QueuePlaylistReference
) => [
  {
    action: () =>
      onRemovePlaylistReference(props.queue.id, playlistReference.id),
    label: "Remove playlist",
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
  <div class="queue-controls">
    <button
      @click="checkForNewTracks"
      :disabled="checkingForNewTracks"
      aria-label="Check for new tracks"
      title="Check for new tracks"
    >
      ↻
    </button>
    <button @click="clearQueue">🚫 Clear</button>
    <button @click="playQueue">▶ Play</button>
  </div>
  <div class="queue-item" v-if="props.queue.items.length">
    <ListItem
      v-for="range in fillerAfter(null)"
      :key="`filler-${range.start}`"
      class="compact standby"
    >
      <span class="track-type" v-text="currentRange === range ? '▶' : '📺'" />
      <div class="track-info">
        <strong class="track-name">Standby</strong>
        {{ formatDuration(range.end - range.start) }}
      </div>
    </ListItem>
    <template v-for="item in props.queue.items" :key="item.id">
      <QueueItemRow
        :item="item"
        :icon="itemTypeIcon(item.type)"
        :actions="queueItemActionsMenuOptions(item)"
        :queue-active="props.queue.active"
        :is-current="currentQueueItem === item"
        :get-current-time="getCurrentTime"
        :seekable-end="seekableEnd"
      />
      <ListItem
        v-for="range in fillerAfter(item.id)"
        :key="`filler-${range.start}`"
        class="compact standby"
      >
        <span class="track-type" v-text="currentRange === range ? '▶' : '📺'" />
        <div class="track-info">
          <strong class="track-name">Standby</strong>
          {{ formatDuration(range.end - range.start) }}
        </div>
      </ListItem>
    </template>
    <hr />
    <h3>Sources</h3>
    <ListItem
      v-for="playlistReference in props.queue.playlists"
      :key="playlistReference.id"
    >
      <span class="track-type" v-text="itemTypeIcon(playlistReference.type)" />
      <div>
        <a
          href=""
          @click.prevent="
            getPlaylist(
              playlistReference.player,
              playlistReference.account.id,
              playlistReference.id
            )
          "
        >
          <strong>{{ playlistReference.name }}</strong></a
        >

        by
        {{ playlistReference.account.displayName }}

        <br />
        <label>
          <input
            type="checkbox"
            v-model="playlistReference.updatesQueue"
            @change="handlePlaylistUpdatesQueue(playlistReference, $event)"
          />Updates Queue</label
        >
      </div>
      <div class="actions">
        <ActionsMenu :options="playlistActionsMenuOptions(playlistReference)" />
      </div>
    </ListItem>
  </div>
  <div v-else>No items in queue.</div>
  <QueueItemDialog
    :item="queueItemDialogItem"
    :on-close="closeQueueItemDialog"
  />
</template>

<style scoped>
header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-inline: 0.5rem;
}

.queue-controls {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
}

.queue-item {
  cursor: default;
}

/* Like queue item rows: dragging across them scrubs, not selects text. */
.standby {
  user-select: none;
  -webkit-user-select: none;
}

/* Fixed width so swapping the type emoji for ▶ doesn't shift the text. */
.track-type {
  flex: none;
  width: 1.25em;
  text-align: center;
  margin-right: 0.5em;
}

.track-info {
  .track-state::before {
    content: " ";
  }
}
</style>

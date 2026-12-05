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
import QueueItemSeeker from "./QueueItemSeeker.vue";
import { nextTick, onMounted, ref, watch } from "vue";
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
import { formatDuration, trackArtistsJoin } from "../helpers";
import { usePlayback } from "../composables/usePlayback";
import { PlayerId } from "../types/VizPlayer";

const { currentQueueItem, currentRange, seekableEnd } = usePlayback();
const props = defineProps<{ queue: Queue }>();
const queueItemDialogItem = ref<QueueItem>(null);

// TODO separate queue items, sources

const isInterstitial = (item: QueueItem) => item.type === "interstitial";

// Filler runs aren't queue items, but show where they sit in the stream as a
// single row each. afterQueueItemId null = filler before the first video.
const fillerAfter = (queueItemId: string | null): PlayoutRange[] =>
  props.queue.active
    ? (store.playout?.ranges ?? []).filter(
        (range) =>
          range.type === "filler" && range.afterQueueItemId === queueItemId
      )
    : [];
// Where the item starts in the stream, once the server has released it.
const itemStart = (item: QueueItem): number | undefined =>
  props.queue.active
    ? store.playout?.ranges.find(
        ({ type, queueItemId }) => type === "video" && queueItemId === item.id
      )?.start
    : undefined;
// Released isn't enough: Safari only seeks up to seekableEnd (live hold-back).
const canGoTo = (item: QueueItem) => {
  const start = itemStart(item);
  return start !== undefined && start <= seekableEnd.value;
};
const goTo = (item: QueueItem) => {
  if (!canGoTo(item)) return;
  // currentTime, not fastSeek: a keyframe snap could land in the previous item.
  store.videoEl.currentTime = itemStart(item);
};

// The playing item shows its seeker; clicking a title shows that item's too
// (e.g. to see how much of it is ready), until playback moves to another item.
const selectedItemId = ref<string | null>(null);
watch(
  () => currentQueueItem.value?.id,
  () => (selectedItemId.value = null)
);
const canSelect = (item: QueueItem) =>
  props.queue.active && !!item.video?.duration;
const selectItem = (item: QueueItem) => {
  if (!canSelect(item)) return;
  goTo(item);
  selectedItemId.value = selectedItemId.value === item.id ? null : item.id;
};
const showsSeeker = (item: QueueItem) =>
  canSelect(item) &&
  (currentQueueItem.value === item || selectedItemId.value === item.id);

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
  setInterval(updateQueueFromPlaylist, newTracksInterval);
});
</script>

<template>
  <div class="queue-controls">
    <button @click="clearQueue">🚫 Clear</button>
    <button @click="playQueue">▶ Play</button>
  </div>
  <div class="queue-item" v-if="props.queue.items.length">
    <ListItem
      v-for="range in fillerAfter(null)"
      :key="`filler-${range.start}`"
      class="compact"
    >
      <span class="track-type">📺</span>
      <span v-if="currentRange === range">▶</span>
      <div class="track-info">
        <strong class="track-name">Standby</strong>
        {{ formatDuration(range.end - range.start) }}
      </div>
    </ListItem>
    <template v-for="item in props.queue.items" :key="item.id">
      <ListItem
        :class="{
          compact: isInterstitial(item),
          'has-seeker': showsSeeker(item),
        }"
      >
        <span class="track-type" v-text="itemTypeIcon(item.type)" />
        <span v-if="currentQueueItem === item">▶</span>
        <div class="track-info">
          <strong
            :class="['track-name', { clickable: canSelect(item) }]"
            @click="selectItem(item)"
            >{{ item.track.name }}</strong
          >
          <span class="track-state">
            <span v-if="item.video?.downloading">⌛︎</span>
            <span
              v-else-if="item.video?.error || item.error"
              :title="item.video?.error || item.error"
              >❌</span
            >
            <span v-else-if="!item.video?.downloaded">❓</span>
          </span>
          <br />
          <span v-if="!isInterstitial(item)">
            {{ trackArtistsJoin(item.track.artists) }}
          </span>
        </div>
        <div class="actions">
          <ActionsMenu :options="queueItemActionsMenuOptions(item)" />
        </div>
        <QueueItemSeeker v-if="showsSeeker(item)" :item="item" />
      </ListItem>
      <ListItem
        v-for="range in fillerAfter(item.id)"
        :key="`filler-${range.start}`"
        class="compact"
      >
        <span class="track-type">📺</span>
        <span v-if="currentRange === range">▶</span>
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

.has-seeker {
  flex-wrap: wrap;
}

.track-type {
  margin-right: 0.5em;
}

.track-info {
  .track-state::before {
    content: " ";
  }
}
</style>

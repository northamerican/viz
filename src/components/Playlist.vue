<script setup lang="ts">
import type { Playlist, Track, ItemType } from "Viz";
import ListItem from "./ListItem.vue";
import ActionsMenu from "./ActionsMenu.vue";
import PanelHeader from "./PanelHeader.vue";
import { onAddItemsToQueue, onAddPlaylistToQueue } from "./Playlist.telefunc";
import { store } from "../store";
import players from "../players";
import { computed, ref, watch } from "vue";
import { trackArtistsJoin } from "../helpers";
import { playerIcons } from "../playerIcons";

const props = defineProps<{ playlist: Playlist }>();

const playerAllowedTypes = computed(
  () => players[props.playlist?.player]?.types ?? []
);
const toast = useToast();

// Filters the tracks by name or artist; cleared when the playlist changes.
const filter = ref("");
watch(
  () => props.playlist?.id,
  () => (filter.value = "")
);
const tracks = computed(() => {
  const all = props.playlist?.tracks ?? [];
  const query = filter.value.trim().toLowerCase();
  if (!query) return all;
  return all.filter((track) =>
    [track.name, ...track.artists].some((text) =>
      text.toLowerCase().includes(query)
    )
  );
});

const addItemsToQueue = async (tracks: Track[], itemType: ItemType) => {
  const { id, account } = props.playlist;
  const queueId = store.view.queueId ?? undefined;

  onAddItemsToQueue(
    queueId,
    tracks.map((track) => ({
      track,
      videoId: null as null,
      removed: false,
      playlistId: id,
      type: itemType,
      accountId: account.id,
    }))
  );
  toast.add({
    title:
      tracks.length === 1 ? "Added to queue" : `${tracks.length} tracks added`,
    description: tracks.length === 1 ? tracks[0].name : undefined,
    icon: "i-lucide-list-plus",
  });
};

const addPlaylistToQueue = async (itemType: ItemType) => {
  const { id, name, player, account } = props.playlist;
  const queueId = store.view.queueId ?? undefined;

  onAddPlaylistToQueue(queueId, {
    id,
    name,
    player,
    account: {
      id: account.id,
      displayName: account.displayName,
      profileUrl: account.profileUrl,
      player: account.player,
    },
    updatesQueue: false,
    type: itemType,
  });
  toast.add({
    title: "Playlist added to queue",
    description: name,
    icon: "i-lucide-list-plus",
  });
};

const deselectPlaylist = () => {
  store.view.playlist = null;
};

const playlistActionsMenuOptions = () => [
  {
    action: () => addPlaylistToQueue("track"),
    label: "Add as Track Playlist",
    icon: "i-lucide-music",
    disabled: !playerAllowedTypes.value.includes("track"),
  },
  {
    action: () => addPlaylistToQueue("interstitial"),
    label: "Add as Interstitial Playlist",
    icon: "i-lucide-clapperboard",
    disabled: !playerAllowedTypes.value.includes("interstitial"),
  },
];

const trackActionsMenuOptions = (track: Track) => [
  {
    action: () => addItemsToQueue([track], "track"),
    label: "Add to Queue as Track",
    icon: "i-lucide-music",
    disabled: !playerAllowedTypes.value.includes("track"),
  },
  {
    action: () => addItemsToQueue([track], "interstitial"),
    label: "Add to Queue as Interstitial",
    icon: "i-lucide-clapperboard",
    disabled: !playerAllowedTypes.value.includes("interstitial"),
  },
];
</script>

<template>
  <div v-if="props.playlist">
    <PanelHeader back @back="deselectPlaylist">
      <template #title>{{ props.playlist.name }}</template>
      <template #description>
        <span class="inline-flex items-center gap-1">
          <UIcon
            :name="playerIcons[props.playlist.player].icon"
            class="size-3"
            :class="playerIcons[props.playlist.player].class"
          />
          {{ props.playlist.account.displayName }} ·
          {{ props.playlist.tracks.length }}
          {{ props.playlist.tracks.length === 1 ? "track" : "tracks" }}
        </span>
      </template>
      <template #trailing>
        <ActionsMenu
          :options="playlistActionsMenuOptions()"
          :trigger="{
            icon: 'i-lucide-list-plus',
            label: 'Add to queue',
            color: 'primary',
            variant: 'soft',
            'aria-label': 'Add playlist to queue',
          }"
        />
      </template>
    </PanelHeader>
    <div v-if="props.playlist.tracks.length > 8" class="px-1 pt-1 pb-2">
      <UInput
        v-model="filter"
        icon="i-lucide-search"
        placeholder="Filter tracks"
        variant="soft"
        class="w-full"
      />
    </div>
    <ListItem v-for="(track, i) in tracks" :key="track.id">
      <span
        class="w-6 flex-none text-right text-xs text-dimmed tabular-nums"
        v-text="filter ? '' : i + 1"
      />
      <div class="min-w-0 flex-1">
        <p
          class="truncate font-medium"
          :title="track.name"
          v-text="track.name"
        />
        <p
          class="truncate text-sm text-muted"
          v-text="trackArtistsJoin(track.artists)"
        />
      </div>
      <div class="actions">
        <ActionsMenu :options="trackActionsMenuOptions(track)" />
      </div>
    </ListItem>
    <UEmpty
      v-if="!tracks.length"
      icon="i-lucide-search-x"
      :title="filter ? 'No matching tracks' : 'This playlist is empty'"
      variant="naked"
      size="sm"
    />
  </div>
</template>

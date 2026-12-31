<script setup lang="ts">
import ListItem from "./ListItem.vue";
import ActionsMenu from "./ActionsMenu.vue";
import PanelHeader from "./PanelHeader.vue";
import { computed, ref, watch } from "vue";
import {
  onLoadPlaylists,
  onLoadPlaylist,
  onPinPlaylist,
  onUnpinPlaylist,
} from "./Playlists.telefunc";
import { store } from "../store";
import type { Account } from "Viz";

const props = defineProps<{ account: Account }>();

const getPlaylists = async () => {
  const { playlists } = await onLoadPlaylists(
    props.account.player,
    props.account.id
  );
  store.view.playlists = playlists;
};

// The row being opened shows a spinner until its tracks arrive.
const loadingPlaylistId = ref<string | null>(null);
const getPlaylist = async (playlistId: string) => {
  store.view.playlist = null;
  loadingPlaylistId.value = playlistId;
  try {
    const { playlist } = await onLoadPlaylist(
      props.account.player,
      props.account.id,
      playlistId
    );
    store.view.playlist = playlist;
  } finally {
    loadingPlaylistId.value = null;
  }
};

const deselectPlaylists = () => {
  store.view.account = null;
  store.view.playlists = null;
};

const togglePin = async (playlistId: string, pinned: boolean) => {
  const { pinnedIds } = pinned
    ? await onUnpinPlaylist(props.account.id, playlistId)
    : await onPinPlaylist(props.account.id, playlistId);
  if (store.view.playlists) store.view.playlists.pinnedIds = pinnedIds;
};

/** Pinned first (in pin order), then the rest in the service's order. */
const playlists = computed(() => {
  const view = store.view.playlists;
  if (!view) return null;

  const pinnedIds = view.pinnedIds ?? [];
  const byId = new Map(view.items.map((item) => [item.id, item]));
  const pinned = pinnedIds
    .filter((id) => byId.has(id))
    .map((id) => ({ ...byId.get(id), pinned: true }));
  const rest = view.items
    .filter(({ id }) => !pinnedIds.includes(id))
    .map((item) => ({ ...item, pinned: false }));

  return { items: [...pinned, ...rest] };
});

watch(
  () => store.view.account,
  () => {
    if (store.view.account) {
      getPlaylists();
    }
  }
);
</script>

<template>
  <div>
    <PanelHeader
      back
      title="Playlists"
      :description="store.view.account?.displayName"
      @back="deselectPlaylists"
    >
      <template v-if="playlists" #trailing>
        <UBadge
          :label="String(playlists.items.length)"
          color="neutral"
          variant="subtle"
        />
      </template>
    </PanelHeader>
    <template v-if="playlists">
      <ListItem
        v-for="playlist in playlists.items"
        :key="playlist.id"
        class="cursor-pointer"
        @click="getPlaylist(playlist.id)"
      >
        <span
          class="flex size-9 flex-none items-center justify-center rounded-md bg-elevated ring ring-default"
        >
          <UIcon
            :name="
              loadingPlaylistId === playlist.id
                ? 'i-lucide-loader-circle'
                : playlist.pinned
                  ? 'i-lucide-pin'
                  : 'i-lucide-list-music'
            "
            class="size-4"
            :class="{
              'animate-spin': loadingPlaylistId === playlist.id,
              'text-primary': playlist.pinned,
              'text-muted': !playlist.pinned,
            }"
          />
        </span>
        <div class="min-w-0 flex-1">
          <p class="truncate font-medium" v-text="playlist.name" />
          <p v-if="playlist.total !== null" class="truncate text-xs text-muted">
            {{ playlist.total }} {{ playlist.total === 1 ? "track" : "tracks" }}
          </p>
        </div>
        <div class="actions" @click.stop>
          <ActionsMenu
            :options="[
              {
                label: playlist.pinned ? 'Unpin' : 'Pin to top',
                icon: playlist.pinned ? 'i-lucide-pin-off' : 'i-lucide-pin',
                action: () => togglePin(playlist.id, playlist.pinned),
              },
            ]"
          />
        </div>
      </ListItem>
    </template>
    <div v-else class="flex flex-col gap-1 px-3 py-2">
      <div v-for="n in 8" :key="n" class="flex items-center gap-3 py-2">
        <USkeleton class="size-9 rounded-md" />
        <div class="flex flex-1 flex-col gap-1.5">
          <USkeleton class="h-3.5 w-1/2" />
          <USkeleton class="h-3 w-1/5" />
        </div>
      </div>
    </div>
  </div>
</template>

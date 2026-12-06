<script setup lang="ts">
import ListItem from "./ListItem.vue";
import ActionsMenu from "./ActionsMenu.vue";
import { computed, watch } from "vue";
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

const getPlaylist = async (playlistId: string) => {
  store.view.playlist = null;
  const { playlist } = await onLoadPlaylist(
    props.account.player,
    props.account.id,
    playlistId
  );
  store.view.playlist = playlist;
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
  <div v-if="playlists">
    <header>
      <h2>
        <button @click="deselectPlaylists">⇦</button>
        Playlists - {{ store.view.account.displayName }}
      </h2>
    </header>
    <div v-for="playlist in playlists.items" :key="playlist.id">
      <ListItem>
        <strong class="name" @click="getPlaylist(playlist.id)"
          ><span v-if="playlist.pinned" title="Pinned">📌 </span
          >{{ playlist.name }}</strong
        >
        <div class="actions">
          <ActionsMenu
            :options="[
              {
                label: playlist.pinned ? 'Unpin' : 'Pin to top',
                action: () => togglePin(playlist.id, playlist.pinned),
              },
            ]"
          />
        </div>
      </ListItem>
    </div>
  </div>
  <p v-else>Loading...</p>
</template>

<style scoped>
/* TODO a (anchor) instead of strong? */
.name {
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
}
</style>

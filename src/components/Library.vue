<script setup lang="ts">
import { computed } from "vue";
import Accounts from "./Accounts.vue";
import Playlist from "./Playlist.vue";
import Playlists from "./Playlists.vue";
import Queues from "./Queues.vue";
import { store } from "../store";

// Playlists show as soon as an account is picked, loading in place.
const libraryView = computed(() =>
  store.view.playlist
    ? "playlist"
    : store.view.account || store.view.playlists
      ? "playlists"
      : "account"
);
</script>

<template>
  <section
    class="library grid grid-cols-1 grid-rows-2 gap-3 sm:gap-4 md:grid-cols-2 md:grid-rows-1"
  >
    <!-- Each panel is stretched to the library's height and scrolls on its
         own; panel headers stick to the top. -->
    <div class="panel">
      <Accounts v-show="libraryView === 'account'" />
      <Playlists
        v-show="libraryView === 'playlists'"
        :account="store.view.account"
      />
      <Playlist
        v-show="libraryView === 'playlist'"
        :playlist="store.view.playlist"
      />
    </div>
    <div class="panel">
      <Queues />
    </div>
  </section>
</template>

<style scoped>
.panel {
  min-height: 0;
  overflow-y: auto;
  border-radius: calc(var(--ui-radius) * 3);
  /* Opaque, so sticky panel headers can match it. */
  --panel-bg: color-mix(in oklab, var(--ui-bg-elevated) 45%, var(--ui-bg));
  background: var(--panel-bg);
  box-shadow: inset 0 0 0 1px var(--ui-border);
  padding: 0 0.5rem 0.5rem;
}
</style>

<script setup lang="ts">
import Account from "./Account.vue";
import LogInButton from "./LogInButton.vue";
import ListItem from "./ListItem.vue";
import PanelHeader from "./PanelHeader.vue";
import players from "../players";
import { onMounted } from "vue";
import { store } from "../store";
import { onReadToken } from "./Accounts.telefunc";
import { tokenPath } from "../consts.ts";
import type { PlayerId } from "../types/VizPlayer";

onMounted(async () => {
  store.updateAccounts();

  const readToken = document.location.pathname.includes(tokenPath());
  if (readToken) {
    // Get playerId by isolating it from pathname
    const playerId = document.location.pathname
      .replace(tokenPath(), "")
      .replaceAll("/", "") as PlayerId;
    const params = new URLSearchParams(document.location.search);
    const code = params.get("code");
    if (code) {
      try {
        await onReadToken({ playerId, code });
        window.location.assign("/");
      } catch (e) {
        console.error(e);
      }
    }
  }
});
</script>

<template>
  <div>
    <PanelHeader
      title="Accounts"
      description="Pick an account to browse its playlists"
    />
    <div v-if="store.accounts?.length">
      <ListItem v-for="account in store.accounts" :key="account.id">
        <Account :account="account" />
      </ListItem>
    </div>
    <UEmpty
      v-else
      icon="i-lucide-user-round-plus"
      title="No accounts yet"
      description="Sign in to a music service to browse your playlists."
      variant="naked"
      size="sm"
    />
    <div class="mt-4 flex flex-col gap-2 px-3 pb-2">
      <p class="text-xs font-semibold tracking-wide text-muted uppercase">
        Add account
      </p>
      <div class="flex flex-wrap gap-2">
        <LogInButton
          v-for="player in players"
          :key="player.id"
          :player="player"
        />
      </div>
    </div>
  </div>
</template>

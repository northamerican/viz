<script setup lang="ts">
import { store } from "../store";
import { onAuthorize, onLogout, onRemove } from "./Account.telefunc";
import type { Account } from "Viz";
import ActionsMenu from "./ActionsMenu.vue";
import players from "../players";
import { playerIcons } from "../playerIcons";

const props = defineProps<{ account: Account }>();

const setAccount = (account: Account) => {
  store.view.account = account;
};

const handleLogin = async () => {
  const redirectUri = await onAuthorize(props.account.player);
  window.location.assign(redirectUri);
};

const handleLogout = async () => {
  await onLogout(props.account);
};

const handleRemove = async () => {
  await onRemove(props.account);
};

const openProfile = () => {
  window.open(props.account.profileUrl);
};

const actionsMenuOptions = () => [
  props.account.isLoggedIn
    ? { action: handleLogout, label: "Log out", icon: "i-lucide-log-out" }
    : { action: handleLogin, label: "Log in", icon: "i-lucide-log-in" },
  {
    action: openProfile,
    label: "Go to Profile",
    icon: "i-lucide-external-link",
  },
  {},
  {
    action: handleRemove,
    label: "Remove",
    icon: "i-lucide-trash-2",
    color: "error" as const,
  },
];
</script>

<template>
  <button
    type="button"
    class="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left disabled:cursor-default"
    :disabled="!account.isLoggedIn"
    @click="setAccount(account)"
  >
    <span
      class="flex size-9 flex-none items-center justify-center rounded-full bg-elevated ring ring-default"
    >
      <UIcon
        :name="playerIcons[account.player].icon"
        class="size-4.5"
        :class="
          account.isLoggedIn ? playerIcons[account.player].class : 'text-dimmed'
        "
      />
    </span>
    <span class="min-w-0 flex-1">
      <span
        class="block truncate font-medium"
        :class="{ 'text-dimmed': !account.isLoggedIn }"
        v-text="account.displayName"
      />
      <span class="block truncate text-xs text-muted">
        {{ players[account.player].name }}
      </span>
    </span>
    <UBadge
      v-if="!account.isLoggedIn"
      label="Logged out"
      color="neutral"
      variant="subtle"
      size="sm"
    />
  </button>
  <div class="actions">
    <ActionsMenu :options="actionsMenuOptions()" />
  </div>
  <UIcon
    v-if="account.isLoggedIn"
    name="i-lucide-chevron-right"
    class="size-4 flex-none text-dimmed"
  />
</template>

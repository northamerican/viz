<script setup lang="ts">
import { ref } from "vue";
import { PlayerId } from "../types/VizPlayer";
import { playerIcons } from "../playerIcons";
import { onAuthorize } from "./LogInButton.telefunc";

const props = defineProps<{
  player: { id: PlayerId; name: string };
}>();

const redirecting = ref(false);

const handleLogin = async () => {
  redirecting.value = true;
  try {
    const redirectUri = await onAuthorize(props.player.id);
    window.location.assign(redirectUri);
  } catch (error) {
    redirecting.value = false;
    throw error;
  }
};
</script>

<template>
  <UButton
    :label="`Sign in with ${props.player.name}`"
    :icon="playerIcons[props.player.id].icon"
    :loading="redirecting"
    color="neutral"
    variant="outline"
    :ui="{ leadingIcon: playerIcons[props.player.id].class }"
    @click="handleLogin"
  />
</template>

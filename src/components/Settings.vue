<script setup lang="ts">
import {
  displayAspectRatios,
  maxQualityOptions,
  receiverAspectRatios,
  widescreenFitOptions,
} from "../consts";
import { store } from "../store";
import { onDeleteVideos, onSaveSettings } from "./Settings.telefunc";

const props = defineProps<{ onClose: () => void }>();
</script>

<template>
  <!-- Teleported to <body> so it isn't painted under later page columns
       (or clipped by its scrolling ancestor). -->
  <Teleport to="body">
    <dialog open @click.self="props.onClose">
      <div class="dialog-content">
        <header>
          <h1>Settings</h1>
          <button @click="props.onClose" aria-label="Close settings">✕</button>
        </header>
        <label
          ><input
            type="checkbox"
            v-model="store.settings.downloadQueueItems"
            @change="() => onSaveSettings(store.settings)"
          />Download queue items</label
        >

        <div>
          <label>
            Maximum video download quality
            <select
              name="maxQuality"
              v-model="store.settings.maxQuality"
              @change="() => onSaveSettings(store.settings)"
            >
              <option
                v-for="quality in maxQualityOptions"
                :value="quality.value"
                :key="quality.label"
              >
                {{ quality.label }}
              </option>
            </select>
          </label>
        </div>

        <div>
          <label>
            Receiver aspect ratio
            <select
              name="receiverRatio"
              v-model="store.settings.receiverAspectRatio"
              @change="() => onSaveSettings(store.settings)"
            >
              <option
                v-for="ratio in receiverAspectRatios"
                :value="ratio.value"
                :key="ratio.label"
              >
                {{ ratio.label }}
              </option>
            </select>
          </label>
        </div>
        <div>
          <label>
            Display aspect ratio
            <select
              name="displayRatio"
              v-model="store.settings.displayAspectRatio"
              @change="() => onSaveSettings(store.settings)"
            >
              <option
                v-for="ratio in displayAspectRatios"
                :value="ratio.value"
                :key="ratio.label"
              >
                {{ ratio.label }}
              </option>
            </select>
          </label>
        </div>
        <div>
          <label>
            Widescreen fit
            <select
              name="widescreenFit"
              v-model="store.settings.widescreenFit"
              @change="() => onSaveSettings(store.settings)"
            >
              <option
                v-for="fit in widescreenFitOptions"
                :value="fit.value"
                :key="fit.value"
              >
                {{ fit.label }}
              </option>
            </select>
          </label>
        </div>
        <div>
          <button @click="onDeleteVideos">Delete Videos</button>
        </div>
      </div>
    </dialog>
  </Teleport>
</template>

<style scoped>
/* Same full-screen backdrop as QueueItemDialog; click outside to close. */
dialog {
  display: flex;
  justify-content: center;
  align-items: center;
  position: fixed;
  border: none;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  background-color: rgb(0 0 0 / 25%);
  z-index: 1000;
}

.dialog-content {
  background: var(--background);
  padding: 1rem;
  max-height: 85vh;
  min-width: min(30rem, 90vw);
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;

  header {
    display: flex;
    justify-content: space-between;
    align-items: center;

    h1 {
      margin: 0;
    }
  }
}
</style>

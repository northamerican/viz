import { reactive } from "vue";
import {
  onGetAccountsAsArray,
  onGetAppUrl,
  onGetPlayout,
  onGetQueuesWithVideos,
  onGetSettings,
} from "./store.telefunc";
import { onGetPlayhead } from "./Playhead.telefunc";
import { VizStore } from "./types/VizStore";

export const store: VizStore = reactive({
  videoEl: null,
  appUrl: "",
  accounts: [],
  queues: [],
  playout: null,
  clock: null,
  hostPlayhead: null,
  previewPoint: null,
  view: {
    // Library
    account: null,
    playlists: null,
    playlist: null,
    queueId: null,
  },

  settings: {
    sourceId: null,
    downloadQueueItems: null,
    maxQuality: null,
    receiverAspectRatio: null,
    displayAspectRatio: null,
    widescreenFit: null,
  },

  async updateAppUrl() {
    this.appUrl = await onGetAppUrl();
  },
  async updateSettings() {
    this.settings = await onGetSettings();
  },
  async updateAccounts() {
    this.accounts = await onGetAccountsAsArray();
  },
  async updateQueues() {
    this.queues = await onGetQueuesWithVideos();
  },
  async updatePlayout() {
    const { clock, ...playout } = await onGetPlayout();
    this.playout = playout;
    this.clock = clock && { ...clock, receivedAt: Date.now() };
  },
  async updatePlayhead() {
    const playhead = await onGetPlayhead();
    this.hostPlayhead = playhead && { ...playhead, receivedAt: Date.now() };
  },
});

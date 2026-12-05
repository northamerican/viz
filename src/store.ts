import { reactive } from "vue";
import {
  onGetAccountsAsArray,
  onGetAppUrl,
  onGetPlayout,
  onGetQueuesWithVideos,
  onGetSettings,
} from "./store.telefunc";
import { VizStore } from "./types/VizStore";

export const store: VizStore = reactive({
  videoEl: null,
  appUrl: "",
  accounts: [],
  queues: [],
  playout: null,
  view: {
    // Library
    account: null,
    playlists: null,
    playlist: null,
    queue: null,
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
    this.playout = await onGetPlayout();
  },
});

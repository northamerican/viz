import { reactive } from "vue";
import {
  onGetAccountsAsArray,
  onGetAppUrl,
  onGetPlayout,
  onGetQueuesWithVideos,
  onGetSettings,
} from "./store.telefunc";
import { onGetPlayhead } from "./Playhead.telefunc";
import type { PlayoutSummary } from "Viz";
import { VizStore } from "./types/VizStore";

// Playout fetches can resolve out of order (playout:write fires on nearly every
// playlist request). A stale one would point the player back at the previous
// stream, aborting its play(). Only the latest request, or a newer local
// setPlayout, may land.
let playoutVersion = 0;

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
    const version = ++playoutVersion;
    const { clock, ...playout } = await onGetPlayout();
    if (version !== playoutVersion) return;
    this.playout = playout;
    this.clock = clock && { ...clock, receivedAt: Date.now() };
  },
  async updatePlayhead() {
    const playhead = await onGetPlayhead();
    this.hostPlayhead = playhead && { ...playhead, receivedAt: Date.now() };
  },
});

/** Set the playout from a local action (a new session), dropping fetches in flight. */
export function setPlayout(playout: PlayoutSummary) {
  playoutVersion++;
  store.playout = playout;
}

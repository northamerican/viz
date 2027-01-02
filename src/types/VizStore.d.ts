import type {
  Account,
  Playlist,
  Playlists,
  PlayoutSummary,
  QueueWithVideos,
} from "Viz";
import type { ReceivedClock, ReceivedPlayhead } from "../playhead";
import type { QueuePoint } from "../queuePoint";
import { SourceId } from "./VizSource";

export type ReceiverAspectRatios = number;
export type DisplayAspectRatios = number;
/** How videos wider than the display are fit: bars, edges cut, or half of each. */
export type WidescreenFit = "letterbox" | "hybrid" | "crop";

export type VizSettings = {
  sourceId: SourceId;
  downloadQueueItems: boolean;
  maxQuality: 720 | 1080 | 1440 | 2160;
  receiverAspectRatio: ReceiverAspectRatios;
  displayAspectRatio: DisplayAspectRatios;
  widescreenFit: WidescreenFit;
};

export type VizStoreData = {
  videoEl: HTMLMediaElement;
  /** Server URL on the LAN; used for media URLs so AirPlay receivers can reach them. */
  appUrl: string;
  accounts: Account[];
  queues: QueueWithVideos[];
  /** The published stream timeline (what is actually in /m3u8). */
  playout: PlayoutSummary | null;
  /** Channel clock from the last playout fetch (fallback "now" for non-host pages). */
  clock: ReceivedClock | null;
  /** What the host page (driving AirPlay) last reported. */
  hostPlayhead: ReceivedPlayhead | null;
  view: {
    account: Account;
    playlists: Playlists;
    playlist: Playlist;
    /** The queue shown in the queue panel; null = the active queue. */
    queueId: string | null;
  };
  settings: VizSettings;
  /** Where a drag is previewing (frames only; the TV moves on release); null when not dragging. */
  previewPoint: QueuePoint | null;
};

export type VizStoreMethods = {
  updateAppUrl: () => Promise<void>;
  updateSettings: () => Promise<void>;
  updateAccounts: () => Promise<void>;
  updateQueues: () => Promise<void>;
  updatePlayout: () => Promise<void>;
  updatePlayhead: () => Promise<void>;
};

export type VizStore = VizStoreData & VizStoreMethods;
export type VizSettingsDbType = Pick<VizStoreData, "settings">;

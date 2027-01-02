declare module "Viz" {
  import { PlayerId } from "./VizPlayer";

  export type AccountBase = {
    id: string;
    displayName: string;
    player: PlayerId;
    isLoggedIn: boolean;
    profileUrl: string;
  };

  export type Account = AccountBase & {
    playlists: Playlists;
  };

  /** Account with tokens */
  export type AccountDbItem = AccountBase & {
    token: string;
    refreshToken?: string;
    /** Pinned playlist ids, in pin order (oldest first). */
    pinnedPlaylistIds?: string[];
  };

  export type ItemType = "track" | "interstitial" | "videoContent";

  export type Track = {
    id: string;
    artists: string[];
    name: string;
    player: PlayerId;
    playerUrl: string;
    videoId?: string;
    addedAt: number;
  };

  export type Playlists = {
    items: PlaylistSummary[];
    /** Pinned playlist ids, in pin order. Their summaries are in items. */
    pinnedIds?: string[];
  };

  export type PlaylistSummaries = {
    items: PlaylistSummary[];
    /** Ids the service definitively reported as not found. */
    missingIds: string[];
  };

  export type PlaylistSummary = {
    id: string;
    name: string;
    total: number | null;
  };

  export type PlaylistMeta = {
    id: string;
    name: string;
    player: PlayerId;
    account: AccountBase;
  };

  export type Playlist = PlaylistMeta & {
    tracks: Track[];
  };

  /**
   * One run of published segments in the stream. Published segments are
   * permanent (the HLS playlist is append-only), so entries are only ever
   * appended or extended, never edited.
   */
  export type PlayoutEntry = {
    type: "video" | "filler";
    /** Queue item this run belongs to (video only). */
    queueItemId: string | null;
    /** Video id (for filler, the filler video). */
    videoId: string;
    /** Segment index of durations[0] within the video (or filler loop). */
    firstSegment: number;
    /** Filler only: number of segments in the filler loop. */
    loopLength?: number;
    durations: number[];
    startedAt: number;
    /** Video only: seconds of the video before this run's first segment (a mid-song start). Absent means 0. */
    videoOffset?: number;
  };

  /** Where a queue left off: a song and the seconds into its video. */
  export type QueuePlayhead = {
    queueItemId: string;
    videoId: string;
    /** Seconds into the video. */
    time: number;
  };

  /** Where a new session's first song begins, when not at segment 0. */
  export type SessionStart = {
    queueItemId: string;
    videoId: string;
    segment: number;
  };

  /** Where a queue starts when it becomes the active one. */
  export type QueueStart =
    | { from: "playhead" }
    | { from: "top" }
    | { from: "item"; queueItemId: string; time?: number };

  export type PlayoutSession = {
    id: string;
    queueId: string | null;
    startTime: number;
    entries: PlayoutEntry[];
    /** Last queue item that started publishing. */
    cursorQueueItemId: string | null;
    lastAppendAt: number;
    /** Channel position (s): what viewers are watching now. Segments are released up to clock + releaseLookaheadSec. */
    clock?: number;
    /** When clock was last advanced (ms). */
    clockAt?: number;
    /** The first song starts at this segment instead of 0. */
    startAt?: SessionStart | null;
    /** Stream ended (#EXT-X-ENDLIST) after a long idle; a new session starts on the next video. */
    offAir: boolean;
  };

  export type PlayoutRange = {
    type: PlayoutEntry["type"];
    queueItemId: string | null;
    /** Filler only: the video queue item this filler run follows. */
    afterQueueItemId: string | null;
    start: number;
    end: number;
    /** Video only: seconds of the video before this range (0 for filler). */
    videoOffset: number;
  };

  export type PlayoutSummary = {
    sessionId: string;
    offAir: boolean;
    ranges: PlayoutRange[];
  };

  export type PlayoutWithClock = PlayoutSummary & {
    /** The channel clock (stream time, s), ageMs measured on the server. */
    clock: { sessionId: string; time: number; ageMs: number } | null;
  };

  export type AlternateVideo = {
    name: string;
    author: string;
    id: string;
    thumbnail: {
      url: string;
      width: number;
      height: number;
    };
  };

  export type VideoThumbnail = {
    url: string;
    width: number;
    height: number;
  };

  export type Video = {
    id: string;
    source: "youtube";
    sourceUrl: string;
    duration: number;
    segmentDurations: number[];
    alternateVideos: AlternateVideo[];
    thumbnail: VideoThumbnail;
    downloading: boolean;
    downloaded: boolean;
    error: string;
    pid?: number;
  };

  export type AddVideoProps = Pick<
    Video,
    "id" | "source" | "sourceUrl" | "thumbnail" | "alternateVideos"
  >;

  export type VideoInfo = {
    videoId: string;
    url: string;
    thumbnail: VideoThumbnail;
    alternateVideos: Video["alternateVideos"];
  };

  export type Videos = {
    [id: string]: Video;
  };

  export type QueueItem = {
    id: string;
    track: Track;
    videoId: string;
    video?: Video;
    removed: boolean;
    error?: string;
    playlistId: string;
    type: ItemType;
    accountId: string;
    /** Guest token of the guest page that added it. Never sent to pages. */
    addedBy?: string;
  };
  export type NewQueueItem = Omit<QueueItem, "id">;

  export type QueueItemWithVideo = Required<QueueItem, "video">;

  export type QueuePlaylistReference = {
    id: string;
    name: string;
    player: PlayerId;
    account: Omit<AccountBase, "isLoggedIn">;
    updatesQueue: boolean;
    type: ItemType;
  };

  export type Queue = {
    id: string;
    name: string;
    active: boolean;
    startTime: number;
    items: QueueItem[];
    playlists: QueuePlaylistReference[];
    /** Where this queue left off; null or absent means the top. */
    playhead?: QueuePlayhead | null;
  };

  export type QueueWithVideos = Queue & {
    totalDuration: number;
    items: QueueItemWithVideo[];
  };
}

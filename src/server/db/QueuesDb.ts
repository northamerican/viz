import { queuesDbName } from "../consts";
import type {
  Queue,
  QueueItem,
  QueuePlayhead,
  QueuePlaylistReference,
  QueueWithVideos,
  NewQueueItem,
} from "Viz";
import { v4 as uuidv4 } from "uuid";
import { VideosDb } from "./VideosDb";
import { vizIntroQueueItem } from "./fixtures/queues";
import { VizEventPreset } from "./adapters/VizEventAdapter";
import { duplicateQueue, nextQueueName } from "../queueActions";

type QueuesDbType = {
  queues: Queue[];
};

const queueItemsDefault = () => structuredClone([vizIntroQueueItem]);
const queuesDbDefault: QueuesDbType = {
  queues: [
    {
      id: uuidv4(),
      name: "Queue 1",
      active: true,
      startTime: Date.now(),
      items: queueItemsDefault(),
      playlists: [],
      playhead: null,
    },
  ],
};

const newQueue = (name: string, active: boolean): Queue => ({
  id: uuidv4(),
  name,
  active,
  startTime: Date.now(),
  items: queueItemsDefault(),
  playlists: [],
  playhead: null,
});

const queuesDb = await VizEventPreset<QueuesDbType>(
  queuesDbName,
  queuesDbDefault
);

export const QueuesDb = {
  async read() {
    await queuesDb.read();
  },

  get queues() {
    return queuesDb.data.queues;
  },

  get queuesWithVideos() {
    return this.queues.map(({ id }) => this.getQueueWithVideos(id));
  },

  get activeQueue(): Queue {
    return this.queues.find(({ active }) => active);
  },

  get activeQueueWithVideos(): QueueWithVideos {
    return this.getQueueWithVideos(this.activeQueue.id);
  },

  get nextDownloadableInQueue(): QueueItem {
    const firstNotDownloaded = this.activeQueueWithVideos.items.find(
      (item) => !item.video?.downloaded && !item.video?.error && !item.error
    );
    // Return QueueItem only if it's idle / not downloading.
    return firstNotDownloaded?.video?.downloading ? null : firstNotDownloaded;
  },

  getQueue(queueId: string): Queue {
    return this.queues.find(({ id }) => id === queueId);
  },

  /** The queue, or an error a stale page can show (deleted in another tab). */
  requireQueue(queueId: string): Queue {
    const queue = this.getQueue(queueId);
    if (!queue) throw new Error("That queue no longer exists");
    return queue;
  },

  getQueueWithVideos(queueId: string): QueueWithVideos {
    const queue = this.getQueue(queueId);
    const itemsWithVideos = queue.items
      .filter((item) => !item.removed)
      .map(this.getItemWithVideo);

    return {
      ...queue,
      items: itemsWithVideos,
      totalDuration: itemsWithVideos.reduce((totalDuration, { video }) => {
        return totalDuration + (video?.duration || 0);
      }, 0),
    };
  },

  getItem(queueItemId: string): QueueItem {
    return this.queues
      .flatMap(({ items }) => items)
      .find(({ id }) => id === queueItemId);
  },

  getItemWithVideo(item: QueueItem): QueueItem {
    return {
      ...item,
      video: VideosDb.getVideo(item.videoId) || null,
    };
  },

  async playQueue(queueId: string) {
    await queuesDb.update(() => {
      this.queues.forEach((queue) => {
        const isTargetQueue = queueId === queue.id;
        queue.active = isTargetQueue;
        if (isTargetQueue) {
          queue.startTime = Date.now();
        }
      });
    });
  },

  async setPlayhead(queueId: string, playhead: QueuePlayhead | null) {
    await queuesDb.update(() => {
      this.getQueue(queueId).playhead = playhead;
    });
  },

  async createQueue(): Promise<Queue> {
    const queue = newQueue(
      nextQueueName(this.queues.map(({ name }) => name)),
      false
    );
    await queuesDb.update(() => {
      this.queues.push(queue);
    });
    return queue;
  },

  async renameQueue(queueId: string, name: string) {
    const queue = this.requireQueue(queueId);
    const trimmed = name.trim();
    if (!trimmed) return;
    await queuesDb.update(() => {
      queue.name = trimmed;
    });
  },

  async duplicateQueue(queueId: string): Promise<Queue> {
    const copy = duplicateQueue(this.requireQueue(queueId), uuidv4);
    await queuesDb.update(() => {
      this.queues.push(copy);
    });
    return copy;
  },

  /**
   * Delete a queue. The playing queue can only go if it is the only one, and
   * is then replaced by a fresh active queue (`replacedActive`), so there is
   * always exactly one active queue.
   */
  async deleteQueue(queueId: string): Promise<{ replacedActive: boolean }> {
    const queue = this.requireQueue(queueId);
    const isOnlyQueue = this.queues.length === 1;
    if (queue.active && !isOnlyQueue) {
      throw new Error("Can't delete the playing queue");
    }

    const activeVideoIds = new Set(
      isOnlyQueue ? [] : this.activeQueue.items.map(({ videoId }) => videoId)
    );
    const videoIds = queue.items
      .map(({ videoId }) => videoId)
      .filter(
        (videoId) => VideosDb.getVideo(videoId) && !activeVideoIds.has(videoId)
      );
    await VideosDb.killVideoProcesses([...new Set(videoIds)]);

    await queuesDb.update(() => {
      queuesDb.data.queues = this.queues.filter(({ id }) => id !== queueId);
      if (isOnlyQueue) {
        this.queues.push(newQueue(nextQueueName([]), true));
      }
    });
    return { replacedActive: isOnlyQueue };
  },

  async addPlaylist(queueId: string, newPlaylist: QueuePlaylistReference) {
    await queuesDb.update(() => {
      const queue = this.getQueue(queueId);
      const existingPlaylist = queue.playlists.find(
        (playlist) => playlist.id === newPlaylist.id
      );
      if (existingPlaylist) return;
      queue.playlists.push(newPlaylist);
    });
  },

  async editPlaylist(
    queueId: string,
    playlistId: string,
    props: Pick<QueuePlaylistReference, "updatesQueue">
  ) {
    await queuesDb.update(() => {
      const queue = this.getQueue(queueId);
      const playlist = queue.playlists.find(({ id }) => playlistId === id);
      Object.assign(playlist, props);
    });
  },

  async removePlaylist(queueId: string, playlistId: string) {
    await queuesDb.update(() => {
      const queue = this.getQueue(queueId);
      queue.playlists = queue.playlists.filter(
        (playlist) => playlist.id !== playlistId
      );
    });
  },

  async addItem(queueId: string, props: QueueItem) {
    this.addItems(queueId, [props]);
  },
  async addItems(queueId: string, items: NewQueueItem[]) {
    const added = items.map((props) => ({ ...props, id: uuidv4() }));
    this.getQueue(queueId).items.push(...added);
    await queuesDb.write();
    return added;
  },

  async editItem(queueItemId: string, props: Partial<QueueItem>) {
    this.editItems([queueItemId], props);
  },
  async editItems(queueItemIds: string[], props: Partial<QueueItem>) {
    queueItemIds.forEach((queueItemId) => {
      const queueItem = this.getItem(queueItemId);
      Object.assign(queueItem, props);
    });
    await queuesDb.write();
  },

  async removeItem(queueItemId: string) {
    this.editItem(queueItemId, { removed: true });
    const { videoId } = this.getItem(queueItemId);
    VideosDb.killVideoProcess(videoId);
  },

  async deleteDb() {
    await queuesDb.update(() => {
      queuesDb.data = structuredClone(queuesDbDefault);
    });
  },
};

import { nextTick } from "vue";
import type { PlayoutSummary } from "Viz";
import { setPlayout, store } from "../store";
import { isRemote, sendControl } from "../tvControl";
import { restartStream, stopStream } from "../player";

/**
 * Point this page's (or the TV host's) player at a stream session the server
 * just changed.
 */
export function useStreamRestart() {
  /** A new session is live: the player's src changes to its URL; play it. */
  const startNewSession = async (summary: PlayoutSummary) => {
    setPlayout(summary);
    if (isRemote) {
      sendControl({ action: "restart" });
      return;
    }
    await nextTick();
    // An aborted play() (the stream changed again) must not go unhandled.
    restartStream(store.videoEl).catch(() => {});
  };

  /** The new session is empty: stop and drop what's loaded. */
  const endSession = async (summary: PlayoutSummary) => {
    const { videoEl } = store;
    setPlayout(summary);
    if (isRemote) {
      sendControl({ action: "stop" });
      return;
    }
    await nextTick();
    stopStream(videoEl);
  };

  return { startNewSession, endSession };
}

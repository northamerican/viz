import { nextTick } from "vue";
import { store } from "../store";
import { controlEventName } from "../consts";
import { cleanControlCommand, type ControlCommand } from "../control";
import { restartStream, stopStream } from "../player";
import { streamSeekPlan } from "../queuePoint";
import { usePlayback } from "./usePlayback";
import { seekableEnd, useJump } from "./useJump";

/**
 * Host page only: carry out what other devices (guests, the host page on a
 * phone) ask of the TV. This page's player is what's playing on it. Safari
 * allows play() here once the page has been interacted with (e.g. Play).
 */
export function useHostControl() {
  const { seekStream, skipBy, nextTrack, previousTrack, activeQueue } =
    usePlayback();
  const { jumpTo } = useJump();

  /** A remote's seek, resolved with the same jump logic as this page's own:
   *  past what this player can reach, a new session there. */
  const seekOrJump = (time: number, play: boolean) => {
    const queue = activeQueue.value;
    const plan = streamSeekPlan(
      store.playout?.ranges ?? [],
      queue?.items ?? [],
      time,
      seekableEnd()
    );
    if (queue && plan.kind === "jump") {
      jumpTo({ queueId: queue.id, ...plan.point }, { play });
      return true;
    }
    seekStream(time);
    return false;
  };

  const run = async (command: ControlCommand) => {
    const el = store.videoEl;
    if (!el) return;
    const play = () => el.play().catch(() => {});
    switch (command.action) {
      case "play":
        if (el.paused) play();
        return;
      case "pause":
        return el.pause();
      case "previous":
        return previousTrack();
      case "next":
        return nextTrack();
      case "skip":
        return skipBy(command.seconds);
      case "seek":
        seekOrJump(command.time, false);
        return;
      case "playFrom":
        if (!seekOrJump(command.time, true)) play();
        return;
      // The remote started or cleared the queue: get the new stream (its
      // playout:write may not have arrived yet) before (re)loading.
      case "restart":
      case "stop":
        await store.updatePlayout();
        await nextTick();
        if (command.action === "stop") return stopStream(el);
        return restartStream(el).catch(() => {});
    }
  };

  /** Listen on the page's event stream. */
  return (eventSource: EventSource) =>
    eventSource.addEventListener(controlEventName, (event) => {
      try {
        const command = cleanControlCommand(JSON.parse(event.data));
        if (command) run(command);
      } catch {
        // Malformed: ignore.
      }
    });
}

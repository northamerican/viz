import { readonly, ref, watch } from "vue";
import { store } from "../store";
import { liveHoldBackSec } from "../consts";
import { isRemote, sendControl } from "../tvControl";
import { planJump, type QueuePoint } from "../queuePoint";
import { onActivateQueue } from "../components/Queue.telefunc";
import { useStreamRestart } from "./useStreamRestart";

// Shared by every caller: a press while a restart is in flight is ignored,
// so one gesture never starts two sessions.
const jumping = ref(false);

/** How far this page can seek into the live stream. */
function seekableEnd() {
  if (isRemote) {
    const listedEnd = store.playout?.ranges.at(-1)?.end ?? 0;
    return Math.max(0, listedEnd - liveHoldBackSec);
  }
  const el = store.videoEl;
  return el?.seekable.length ? el.seekable.end(el.seekable.length - 1) : 0;
}

/** How long a new session may take to become playable before the guard lets go. */
const sessionStartTimeoutMs = 10_000;

/**
 * Resolves once the new session is playable: on the host, its player is
 * playing (or can play); on a remote, the host page reports the new session.
 * Gives up after sessionStartTimeoutMs.
 */
function whenSessionPlayable(sessionId: string) {
  return new Promise<void>((resolve) => {
    let done = () => {};
    const timer = setTimeout(() => done(), sessionStartTimeoutMs);
    if (isRemote) {
      const stop = watch(
        () => store.hostPlayhead?.sessionId,
        (id) => id === sessionId && done()
      );
      done = () => {
        stop();
        clearTimeout(timer);
        resolve();
      };
      if (store.hostPlayhead?.sessionId === sessionId) done();
      return;
    }
    const el = store.videoEl;
    if (!el) {
      clearTimeout(timer);
      return resolve();
    }
    const events = ["playing", "canplay"];
    done = () => {
      events.forEach((name) => el.removeEventListener(name, done));
      clearTimeout(timer);
      resolve();
    };
    events.forEach((name) => el.addEventListener(name, done));
  });
}

/**
 * Carry out a jump to a queue point: an instant seek when it is already in the
 * live stream, otherwise one new stream session there.
 */
export function useJump() {
  const toast = useToast();
  const { startNewSession } = useStreamRestart();

  const jumpTo = async (point: QueuePoint, opts: { play?: boolean } = {}) => {
    if (jumping.value) return;
    jumping.value = true;
    try {
      const activeQueueId =
        store.queues.find(({ active }) => active)?.id ?? null;
      const plan = planJump(
        point,
        activeQueueId,
        store.playout?.ranges ?? [],
        seekableEnd()
      );
      if (plan.kind === "seek") {
        if (isRemote) {
          await sendControl({
            action: opts.play ? "playFrom" : "seek",
            time: plan.time,
          });
        } else if (store.videoEl) {
          store.videoEl.currentTime = plan.time;
          if (opts.play) store.videoEl.play().catch(() => {});
        }
        return;
      }
      const summary = await onActivateQueue(plan.point.queueId, {
        from: "item",
        queueItemId: plan.point.queueItemId,
        time: plan.point.time,
      });
      await startNewSession(summary);
      // The new stream isn't playable yet (the player's seekable is empty
      // until it loads): keep ignoring presses until it is, or 10 s pass.
      await whenSessionPlayable(summary.sessionId);
    } catch (error) {
      toast.add({
        title: error instanceof Error ? error.message : "Couldn't jump there",
        icon: "i-lucide-circle-alert",
        color: "error",
      });
    } finally {
      jumping.value = false;
    }
  };

  return { jumping: readonly(jumping), jumpTo };
}

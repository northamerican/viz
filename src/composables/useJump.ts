import { readonly, ref } from "vue";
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
      await startNewSession(
        await onActivateQueue(plan.point.queueId, {
          from: "item",
          queueItemId: plan.point.queueItemId,
          time: plan.point.time,
        })
      );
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

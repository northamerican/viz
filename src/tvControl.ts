import { computed, ref, watch } from "vue";
import throttle from "lodash.throttle";
import { store } from "./store";
import { hostReportMaxAgeMs, isHostHostname } from "./playhead";
import { onControl } from "./Control.telefunc";
import type { ControlCommand } from "./control";

/**
 * Not the host machine: this page has no player of its own and controls the
 * TV through the host page instead (the guest page, or the host page opened
 * on a phone with ?host).
 */
export const isRemote = !isHostHostname(location.hostname);

/**
 * Whether the TV is paused, as the host page last reported: null when there's
 * nothing to control (host page closed, or its report is stale or for an old
 * stream).
 */
export const hostPaused = computed(() => {
  const host = store.hostPlayhead;
  if (!host || host.gone || host.sessionId !== store.playout?.sessionId)
    return null;
  const age = host.ageMs + (Date.now() - host.receivedAt);
  return age < hostReportMaxAgeMs ? host.paused : null;
});

export const tvAvailable = computed(() => hostPaused.value !== null);

// Between a tap and the host's next report, show what was asked for. Shared
// by every component, so they all agree.
const requestedPlay = ref<boolean | null>(null);
let requestTimer: ReturnType<typeof setTimeout> | undefined;
watch(
  () => store.hostPlayhead,
  () => (requestedPlay.value = null)
);

/** Whether to show the TV as playing. */
export const tvShowsPlaying = computed(() =>
  requestedPlay.value !== null
    ? requestedPlay.value
    : hostPaused.value === false
);

/** Ask the host page to do something. False when the server can't be reached. */
export async function sendControl(command: ControlCommand) {
  if (command.action === "play" || command.action === "pause") {
    requestedPlay.value = command.action === "play";
    clearTimeout(requestTimer);
    // The host didn't respond (e.g. the browser blocked play): show the truth.
    requestTimer = setTimeout(() => (requestedPlay.value = null), 5000);
  }
  try {
    await onControl(command);
    return true;
  } catch {
    requestedPlay.value = null;
    return false;
  }
}

/** Play or pause the TV, whichever it isn't showing. */
export const toggleTv = () =>
  sendControl({ action: tvShowsPlaying.value ? "pause" : "play" });

/** Seeks while dragging: one every 250 ms is plenty, the last one always. */
export const sendSeek = throttle(
  (time: number) => sendControl({ action: "seek", time }),
  250
);

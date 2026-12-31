import { onScopeDispose, watch } from "vue";
import { store } from "../store";
import { onReportPlayhead } from "../Playhead.telefunc";

const reportIntervalMs = 5000;
const reportEvents = ["play", "pause", "seeked"];

/**
 * Host page only: tell the server where this player is. It drives AirPlay,
 * so its playhead is what's on the TV; other pages show that.
 * Call once (App.vue).
 */
export function useReportPlayhead() {
  const report = (gone = false) => {
    const el = store.videoEl;
    const sessionId = store.playout?.sessionId;
    if (!el || !sessionId) return;
    onReportPlayhead({
      sessionId,
      time: el.currentTime,
      paused: el.paused,
      gone,
    }).catch(() => {});
  };
  const onEvent = () => report();
  const onPageHide = () => report(true);

  watch(
    () => store.videoEl,
    (el, oldEl) => {
      reportEvents.forEach((type) => {
        oldEl?.removeEventListener(type, onEvent);
        el?.addEventListener(type, onEvent);
      });
    },
    { immediate: true }
  );
  const interval = setInterval(onEvent, reportIntervalMs);
  window.addEventListener("pagehide", onPageHide);

  onScopeDispose(() => {
    clearInterval(interval);
    window.removeEventListener("pagehide", onPageHide);
    reportEvents.forEach((type) =>
      store.videoEl?.removeEventListener(type, onEvent)
    );
  });
}

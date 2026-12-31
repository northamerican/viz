import { onScopeDispose, watch } from "vue";
import { store } from "../store";
import { onReportPlayhead } from "../Playhead.telefunc";
import { playheadReportFrom } from "../playhead";
import { playheadPath } from "../consts";

const reportIntervalMs = 5000;
const reportEvents = ["play", "pause", "seeked"];

/**
 * Host page only: tell the server where this player is. It drives AirPlay,
 * so its playhead is what's on the TV; other pages show that.
 * Call once (App.vue).
 */
export function useReportPlayhead() {
  const tabId = crypto.randomUUID();
  const reportNow = (gone = false) => {
    const el = store.videoEl;
    return el && playheadReportFrom(el, store.playout?.sessionId, tabId, gone);
  };
  const onEvent = () => {
    const report = reportNow();
    if (report) onReportPlayhead(report).catch(() => {});
  };
  // The page is unloading: a beacon is delivered even after it's gone.
  const onPageHide = () => {
    const report = reportNow(true);
    if (report) navigator.sendBeacon(playheadPath, JSON.stringify(report));
  };

  watch(
    () => store.videoEl,
    (el, oldEl) => {
      reportEvents.forEach((type) => {
        oldEl?.removeEventListener(type, onEvent);
        el?.addEventListener(type, onEvent);
      });
    },
    { immediate: true },
  );
  const interval = setInterval(onEvent, reportIntervalMs);
  window.addEventListener("pagehide", onPageHide);

  onScopeDispose(() => {
    clearInterval(interval);
    window.removeEventListener("pagehide", onPageHide);
    reportEvents.forEach((type) =>
      store.videoEl?.removeEventListener(type, onEvent),
    );
  });
}

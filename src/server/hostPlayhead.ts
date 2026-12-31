import {
  acceptsReport,
  isPlayheadReport,
  type PlayheadReport,
  type ServedPlayhead,
} from "../playhead";

// In memory on a global: telefunc and the HTTP server load separate module
// instances, and a stale playhead is worthless after a restart anyway.

/** Store a host report (validated; another tab can't override a playing one). */
export function setHostPlayhead(report: unknown) {
  if (!isPlayheadReport(report)) return;
  if (!acceptsReport(getHostPlayhead(), report)) return;
  const { tabId, sessionId, time, paused, gone } = report;
  const clean: PlayheadReport = { tabId, sessionId, time, paused, gone };
  globalThis.vizHostPlayhead = { report: clean, receivedAt: Date.now() };
  vizEventEmitter.emit("playhead:write");
}

export function getHostPlayhead(): ServedPlayhead | null {
  const stored = globalThis.vizHostPlayhead;
  if (!stored) return null;
  return { ...stored.report, ageMs: Date.now() - stored.receivedAt };
}

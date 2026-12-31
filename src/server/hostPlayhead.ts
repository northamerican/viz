import type { PlayheadReport, ServedPlayhead } from "../playhead";

// In memory on a global: telefunc and the HTTP server load separate module
// instances, and a stale playhead is worthless after a restart anyway.

export function setHostPlayhead(report: PlayheadReport) {
  globalThis.vizHostPlayhead = { report, receivedAt: Date.now() };
  vizEventEmitter.emit("playhead:write");
}

export function getHostPlayhead(): ServedPlayhead | null {
  const stored = globalThis.vizHostPlayhead;
  if (!stored) return null;
  return { ...stored.report, ageMs: Date.now() - stored.receivedAt };
}

import type { PlayheadReport } from "./playhead";
import { getHostPlayhead, setHostPlayhead } from "./server/hostPlayhead";

const isReport = (r: PlayheadReport) =>
  typeof r?.sessionId === "string" &&
  Number.isFinite(r.time) &&
  r.time >= 0 &&
  typeof r.paused === "boolean" &&
  typeof r.gone === "boolean";

/** The host page reports what it (and so the AirPlay TV) is playing. */
export async function onReportPlayhead(report: PlayheadReport) {
  if (!isReport(report)) return;
  const { sessionId, time, paused, gone } = report;
  setHostPlayhead({ sessionId, time, paused, gone });
}

export async function onGetPlayhead() {
  return getHostPlayhead();
}

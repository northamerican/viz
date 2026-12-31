import type { PlayheadReport } from "./playhead";
import { getHostPlayhead, setHostPlayhead } from "./server/hostPlayhead";

/** The host page reports what it (and so the AirPlay TV) is playing. */
export async function onReportPlayhead(report: PlayheadReport) {
  setHostPlayhead(report);
}

export async function onGetPlayhead() {
  return getHostPlayhead();
}

import type { PlayoutRange } from "Viz";

/** What the host page (the one driving AirPlay) says it's playing. */
export type PlayheadReport = {
  /** Which host tab sent it (several can be open). */
  tabId: string;
  sessionId: string;
  /** Stream time (s). */
  time: number;
  paused: boolean;
  /** The host page closed. */
  gone: boolean;
};

/** As served: ageMs is measured on the server, so clock skew doesn't matter. */
export type ServedPlayhead = PlayheadReport & { ageMs: number };

/** receivedAt: client Date.now() when the response arrived. */
export type ReceivedPlayhead = ServedPlayhead & { receivedAt: number };

/** The server's channel clock (stream time it releases segments around). */
export type ReceivedClock = {
  sessionId: string;
  time: number;
  ageMs: number;
  receivedAt: number;
};

/** Background tabs throttle timers; past this, a host report isn't trusted. */
export const hostReportMaxAgeMs = 300000;

const elapsedMs = (
  { ageMs, receivedAt }: { ageMs: number; receivedAt: number },
  now: number
) => ageMs + (now - receivedAt);

/**
 * What's on the TV now, in stream time: the host's playhead if it's current,
 * else the channel clock, else null.
 */
export function resolveStreamTime(
  sessionId: string | null,
  host: ReceivedPlayhead | null,
  clock: ReceivedClock | null,
  now: number
): number | null {
  if (!sessionId) return null;

  if (host && host.sessionId === sessionId && !host.gone) {
    const elapsed = elapsedMs(host, now);
    if (elapsed < hostReportMaxAgeMs)
      return host.time + (host.paused ? 0 : elapsed / 1000);
  }

  if (clock && clock.sessionId === sessionId)
    return clock.time + elapsedMs(clock, now) / 1000;

  return null;
}

/**
 * Stream time as the host plays it: the host skips filler once a video
 * follows it (useStreamGuards), so time that would fall in such filler runs
 * on from that video's start instead. Filler with nothing after it (standby)
 * airs as is. Never past the end of what's listed.
 */
export function skipFillerTime(ranges: PlayoutRange[], time: number) {
  let skipped = false;
  for (let i = 0; i < ranges.length; i++) {
    const { type, start, end } = ranges[i];
    if (type !== "filler" || time < start || time >= end) continue;
    const next = ranges.slice(i + 1).find((range) => range.type === "video");
    if (!next) break;
    time = next.start + (time - start);
    skipped = true;
    i = ranges.indexOf(next) - 1; // the new time may land in later filler
  }
  return skipped ? Math.min(time, ranges.at(-1)!.end) : time;
}

/**
 * The server's channel clock, caught up to a playing host (which skips
 * filler, so runs ahead of a clock that doesn't). Only forward: moving the
 * clock back would stop the playlist growing, which Safari doesn't survive.
 */
export function syncClockToHost(
  clock: number,
  sessionId: string,
  host: Omit<ServedPlayhead, "tabId"> | null
) {
  if (
    !host ||
    host.sessionId !== sessionId ||
    host.gone ||
    host.paused ||
    host.ageMs >= hostReportMaxAgeMs
  )
    return clock;
  return Math.max(clock, host.time + host.ageMs / 1000);
}

/** The host page is opened on the machine running the server. */
export const isHostHostname = (hostname: string) =>
  ["127.0.0.1", "localhost", "::1", "[::1]"].includes(hostname);

export function isPlayheadReport(r: unknown): r is PlayheadReport {
  const report = r as PlayheadReport;
  return (
    typeof report?.tabId === "string" &&
    typeof report.sessionId === "string" &&
    Number.isFinite(report.time) &&
    report.time >= 0 &&
    typeof report.paused === "boolean" &&
    typeof report.gone === "boolean"
  );
}

/**
 * Whether the server should replace the report it holds. Another host tab
 * (an idle one, or one closing) can't override a tab that's playing.
 */
export function acceptsReport(
  current: ServedPlayhead | null,
  incoming: PlayheadReport
) {
  if (!current || current.tabId === incoming.tabId) return true;
  const currentPlaying =
    !current.gone && !current.paused && current.ageMs < hostReportMaxAgeMs;
  if (!currentPlaying) return true;
  return !incoming.gone && !incoming.paused;
}

/** The report for a player, or null before it has loaded (position reads 0). */
export function playheadReportFrom(
  el: { currentTime: number; paused: boolean; readyState: number },
  sessionId: string | undefined,
  tabId: string,
  gone: boolean
): PlayheadReport | null {
  if (!sessionId || el.readyState === 0) return null;
  return { tabId, sessionId, time: el.currentTime, paused: el.paused, gone };
}

/**
 * The stream time a page shows as "now": the host's own player; otherwise
 * what's on the TV (resolved from the host report / clock), falling back to
 * the page's own player, or NaN (nothing playing) if it has none.
 */
export function pagePosition(
  isHost: boolean,
  hasPlayer: boolean,
  ownTime: number,
  resolved: number | null
) {
  if (isHost && hasPlayer) return ownTime;
  if (resolved !== null) return resolved;
  return hasPlayer ? ownTime : NaN;
}

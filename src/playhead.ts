/** What the host page (the one driving AirPlay) says it's playing. */
export type PlayheadReport = {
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

/** The host page is opened on the machine running the server. */
export const isHostHostname = (hostname: string) =>
  ["127.0.0.1", "localhost", "::1", "[::1]"].includes(hostname);

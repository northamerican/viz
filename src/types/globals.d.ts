import type { EventEmitter } from "events";
import type { PlayheadReport } from "../playhead";

declare global {
  var vizEventEmitter: EventEmitter;
  /** Latest host playhead report (server only, in memory). */
  var vizHostPlayhead:
    { report: PlayheadReport; receivedAt: number } | undefined;
  /** Serializes playout work (publish ticks, session switches) across module instances. */
  var vizPlayoutChain: Promise<void>;
}

/**
 * What another device asks the host page (the one playing to the TV) to do.
 * Sent through the server as a "control" event; only the host page obeys.
 */
export type ControlCommand =
  | { action: "play" | "pause" | "previous" | "next" | "restart" | "stop" }
  | { action: "skip"; seconds: number }
  | { action: "seek" | "playFrom"; time: number };

const plainActions = ["play", "pause", "previous", "next", "restart", "stop"];
const isFiniteNumber = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n);

/** Only well-formed commands, with nothing else attached. */
export function cleanControlCommand(c: unknown): ControlCommand | null {
  const command = c as Record<string, unknown> | null;
  const action = command?.action;
  if (typeof action !== "string") return null;
  if (plainActions.includes(action)) return { action } as ControlCommand;
  if (action === "skip" && isFiniteNumber(command.seconds))
    return { action, seconds: command.seconds };
  if (
    (action === "seek" || action === "playFrom") &&
    isFiniteNumber(command.time) &&
    command.time >= 0
  )
    return { action, time: command.time };
  return null;
}

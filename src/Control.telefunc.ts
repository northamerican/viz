import { cleanControlCommand } from "./control";

/** Another device controls the TV: the host page, which drives it, obeys. */
export async function onControl(command: unknown) {
  const clean = cleanControlCommand(command);
  if (clean) vizEventEmitter.emit("control", clean);
}

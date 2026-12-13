import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);

type TvState = "Yes" | "No";

const runShortcut = async (name: string) =>
  (await execAsync(`shortcuts run "${name}" < /dev/null | tee`)).stdout;

export async function onGetTvState() {
  const tvState = (await runShortcut("Get Viz monitors state")) as TvState;

  if (tvState === "No") {
    return false;
  } else if (tvState === "Yes") {
    return true;
  }
  return null;
}

export async function onToggleTv() {
  const tvState = await onGetTvState();

  await runShortcut(tvState ? "Viz monitors off" : "Viz monitors on");

  return await onGetTvState();
}

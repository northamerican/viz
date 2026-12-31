import { onMounted, onUnmounted } from "vue";
import { store } from "../store";
import { usePlayback } from "./usePlayback";

// Fields where Space is part of using the control (typing, opening a
// select, ticking a checkbox). The range seeker is the one input Space has
// no use in, so it's captured like everything else. The role selectors cover
// Nuxt UI's switches, selects and menus, which are buttons, not inputs.
const spaceFields = [
  "textarea",
  "select",
  "input:not([type=range])",
  "[role=switch]",
  "[role=checkbox]",
  "[role=combobox]",
  "[role=listbox]",
  "[role=option]",
  "[role=menu]",
  "[role=menuitem]",
].join(", ");

const keepsSpace = (target: EventTarget | null) => {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.matches(spaceFields)) return true;
  // e.g. the Get Info preview: Space should drive that video, not the stream.
  if (target instanceof HTMLMediaElement) return target !== store.videoEl;
  return false;
};

const isSpace = (e: KeyboardEvent) =>
  e.code === "Space" && !e.metaKey && !e.ctrlKey && !e.altKey;

/**
 * Space anywhere in the app toggles the player's play/pause. Captured before
 * focused buttons see it: otherwise Space re-clicks whatever was last clicked
 * (e.g. the queue's ▶ Play, which restarts the queue) and scrolls the columns.
 */
export const useSpaceToPlayPause = () => {
  const { playPause } = usePlayback();

  const onKeyDown = (e: KeyboardEvent) => {
    if (!isSpace(e) || e.isComposing || keepsSpace(e.target)) return;
    e.preventDefault();
    if (!e.repeat) playPause();
  };
  // Buttons activate on Space's keyup, so that has to be swallowed too.
  const onKeyUp = (e: KeyboardEvent) => {
    if (!isSpace(e) || keepsSpace(e.target)) return;
    e.preventDefault();
  };

  onMounted(() => {
    window.addEventListener("keydown", onKeyDown, { capture: true });
    window.addEventListener("keyup", onKeyUp, { capture: true });
  });
  onUnmounted(() => {
    window.removeEventListener("keydown", onKeyDown, { capture: true });
    window.removeEventListener("keyup", onKeyUp, { capture: true });
  });
};

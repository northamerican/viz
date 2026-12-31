import { watch } from "vue";
import { store } from "../store";

const key = "viz-resume";
type Saved = { sessionId: string; time: number; playing: boolean; at: number };
// Past this, a reload is really a new visit: don't jump anywhere.
const maxAgeMs = 60000;

const seekableEnd = (el: HTMLMediaElement) =>
  el.seekable.length ? el.seekable.end(el.seekable.length - 1) : 0;

function takeSaved(): Saved | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
    sessionStorage.removeItem(key);
    return saved && Date.now() - saved.at < maxAgeMs ? saved : null;
  } catch {
    return null;
  }
}

/**
 * Host page only: after a reload, carry on where the stream was, playing if
 * it was. Browsers may refuse play() on a fresh page (Safari unless the site
 * is allowed to auto-play); onBlocked says so. Call once (App.vue).
 */
export function useResumeAfterReload(onBlocked: () => void) {
  const saved = takeSaved();

  window.addEventListener("pagehide", () => {
    const el = store.videoEl;
    const sessionId = store.playout?.sessionId;
    if (!el || !sessionId || el.readyState === 0) return;
    const state: Saved = {
      sessionId,
      time: el.currentTime,
      playing: !el.paused,
      at: Date.now(),
    };
    sessionStorage.setItem(key, JSON.stringify(state));
  });

  if (!saved) return;
  const resume = (el: HTMLMediaElement) => {
    // The stream kept going while the page reloaded.
    const elapsed = saved.playing ? (Date.now() - saved.at) / 1000 : 0;
    el.currentTime = Math.min(saved.time + elapsed, seekableEnd(el));
    if (saved.playing)
      el.play().catch((e) => {
        if (e instanceof DOMException && e.name === "NotAllowedError")
          onBlocked();
      });
  };
  // Once the same stream is loaded (a new session means start fresh).
  const stop = watch(
    () => [store.videoEl, store.playout?.sessionId] as const,
    ([el, sessionId]) => {
      if (!el || !sessionId) return;
      stop();
      if (sessionId !== saved.sessionId) return;
      if (el.readyState >= 1) resume(el);
      else
        el.addEventListener("loadedmetadata", () => resume(el), { once: true });
    }
  );
}

import { onScopeDispose, ref, watch } from "vue";
import { store } from "../store";

const wirelessChangedEvent = "webkitcurrentplaybacktargetiswirelesschanged";

/**
 * Whether the video is currently playing on an AirPlay receiver (WebKit only;
 * always false elsewhere). Not to be confused with
 * `webkitplaybacktargetavailabilitychanged`, which only reports whether any
 * receiver is reachable.
 */
export function useAirPlayState() {
  const isAirPlaying = ref(false);

  const update = () => {
    // @ts-expect-error WebKit vendor specific
    isAirPlaying.value = !!store.videoEl?.webkitCurrentPlaybackTargetIsWireless;
  };

  watch(
    () => store.videoEl,
    (newVideoEl, oldVideoEl) => {
      oldVideoEl?.removeEventListener(wirelessChangedEvent, update);
      newVideoEl?.addEventListener(wirelessChangedEvent, update);
      // The element may already be casting (e.g. after a remount).
      update();
    },
    { immediate: true }
  );

  onScopeDispose(() =>
    store.videoEl?.removeEventListener(wirelessChangedEvent, update)
  );

  return { isAirPlaying };
}

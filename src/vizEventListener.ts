import { eventsPath, serverEventNames } from "./consts";
import { store } from "./store";
import type { VizStoreMethods } from "./types/VizStore";

type ServerEventMap = {
  [EventName in (typeof serverEventNames)[number]]: keyof VizStoreMethods;
};

const serverEventMap: ServerEventMap = {
  "accounts:write": "updateAccounts",
  "settings:write": "updateSettings",
  "queues:write": "updateQueues",
  "videos:write": "updateQueues",
  "playout:write": "updatePlayout",
  "playhead:write": "updatePlayhead",
};

// Listen for server events, call store method. A new connection per call:
// the caller closes it on unmount, and a closed EventSource can't reopen.
export function vizEventListener() {
  const eventSource = new EventSource(eventsPath);
  Object.entries(serverEventMap).map(([eventName, storeMethod]) => {
    eventSource.addEventListener(eventName, () => store[storeMethod]());
  });

  return eventSource;
}

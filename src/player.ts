/** Start the (new) stream from the top: after Play, src is a new session. */
export function restartStream(el: HTMLMediaElement) {
  el.load();
  if (el.fastSeek) el.fastSeek(0);
  else el.currentTime = 0;
  return el.play();
}

/** Stop and drop what's loaded: after clearing, the stream is gone. */
export function stopStream(el: HTMLMediaElement) {
  el.pause();
  el.load();
}

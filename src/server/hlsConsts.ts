// Pure: no env or network reads, so tests can import it (unlike ./consts).

export const hlsSegmentPath = (
  videoId: string,
  segmentIndex: number | string
) => `/hls/${videoId}/${videoId}${segmentIndex}.ts`;

// Apple requires TARGETDURATION to never change during a live playlist, so it
// is pinned (the main encoder keeps segments ~6 s).
export const pinnedTargetDuration = 8;

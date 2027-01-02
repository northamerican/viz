// Telling a scrub across a queue row apart from a scroll of the queue. A
// finger has to pan the list through the rows, so on touch the least vertical
// movement means scroll, and a press only scrubs once it has gone well
// sideways while staying level.

export type PressKind = "pending" | "scrub" | "scroll";

/** Sideways movement (px) before a mouse press counts as a scrub. */
const mouseThreshold = 4;
/** Vertical movement (px) that makes a touch or pen press a scroll. Small:
 *  scrolling is what a finger on the list usually means. */
const scrollSlop = 6;
/** Sideways movement (px) a touch or pen press needs, still within
 *  scrollSlop vertically (so within ~17° of horizontal), to scrub. */
const scrubDistance = 20;
/** A touch this soon (ms) after the list scrolled just stops the scroll. */
const scrollSettle = 250;

/** What a press has turned into, given how far it moved (dx, dy in px). */
export const classifyPress = (
  dx: number,
  dy: number,
  pointerType: string
): PressKind => {
  if (pointerType === "mouse")
    return Math.abs(dx) >= mouseThreshold ? "scrub" : "pending";
  if (Math.abs(dy) >= scrollSlop) return "scroll";
  return Math.abs(dx) >= scrubDistance ? "scrub" : "pending";
};

/** Touch or pen pressed while the list was still scrolling (or just had):
 *  that press stops the scroll and shouldn't scrub or play. */
export const touchedWhileScrolling = (
  pointerType: string,
  now: number,
  lastScrollAt: number
) => pointerType !== "mouse" && now - lastScrollAt < scrollSettle;

/** Whether a press can scrub a row. On touch or pen only the playing row
 *  scrubs, so a stray drag elsewhere in the list can't jump to another song. */
export const canScrubRow = (pointerType: string, isCurrent: boolean) =>
  pointerType === "mouse" || isCurrent;

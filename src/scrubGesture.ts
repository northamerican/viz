// Telling a scrub across a queue row apart from a scroll of the queue. A
// finger has to pan the list through the rows, so on touch a press only
// scrubs once it has clearly gone sideways.

export type PressKind = "pending" | "scrub" | "scroll";

/** Sideways movement (px) before a mouse press counts as a scrub. */
const mouseThreshold = 4;
/** Movement (px) before a touch or pen press is judged at all. */
const touchThreshold = 10;
/** On touch, sideways must beat vertical by more than this to scrub. */
const sidewaysRatio = 2;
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
  if (Math.hypot(dx, dy) < touchThreshold) return "pending";
  return Math.abs(dx) > sidewaysRatio * Math.abs(dy) ? "scrub" : "scroll";
};

/** Touch or pen pressed while the list was still scrolling (or just had):
 *  that press stops the scroll and shouldn't scrub or play. */
export const touchedWhileScrolling = (
  pointerType: string,
  now: number,
  lastScrollAt: number
) => pointerType !== "mouse" && now - lastScrollAt < scrollSettle;

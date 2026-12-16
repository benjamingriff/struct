// Sideways swipes between days. Pure so the thresholds can be tested without React Native.
// Distances are in points, velocity in points per millisecond. A claim measures from where the touch started;
// a release from where the swipe was claimed, as PanResponder resets its distances then.

/** A move this far sideways, and mostly sideways, takes the touch from taps and vertical scrolling. */
const CLAIM = 12;
/** A released swipe changes day past this distance, or past FLICK at FLICK_SPEED or faster. */
const DISTANCE = 64;
const FLICK = 32;
const FLICK_SPEED = 0.3;

const sideways = (dx: number, dy: number) => Math.abs(dx) > 2 * Math.abs(dy);

/** Whether a moving touch is a day swipe rather than a tap, a scroll or a drag. */
export function claimsSwipe(dx: number, dy: number) {
  return Math.abs(dx) >= CLAIM && sideways(dx, dy);
}

/** The day step a released swipe asks for, as the arrows use it: a swipe left is the next day. */
export function swipeStep(dx: number, dy: number, vx: number): -1 | 0 | 1 {
  if (!sideways(dx, dy)) return 0;
  const flick = Math.abs(dx) >= FLICK && Math.abs(vx) >= FLICK_SPEED && Math.sign(vx) === Math.sign(dx);
  if (Math.abs(dx) < DISTANCE && !flick) return 0;
  return dx < 0 ? 1 : -1;
}

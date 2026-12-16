// web addition: double-tap detection shared by touch Jump and the gamepad A button (second press
// within the window of the first = high jump)
export const DOUBLE_TAP_MS = 300

export function isDoubleTap(prev: number, now: number, windowMs = DOUBLE_TAP_MS): boolean {
  return now - prev <= windowMs
}

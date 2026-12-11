// Web addition: a mouse wheel zooms, a trackpad two-finger swipe pans and its pinch zooms.
export type WheelMove = { zoom: number } | { x: number; y: number }

const GESTURE_MS = 200 // events this close belong to one swipe

type Wheel = Pick<WheelEvent, "deltaMode" | "deltaX" | "deltaY" | "ctrlKey" | "timeStamp"> & {
  wheelDeltaY?: number
}

// a wheel notch: line mode (Firefox), a big vertical-only step or a multiple of 120
function isNotch(e: Wheel): boolean {
  if (e.deltaMode !== 0) return true
  if (e.deltaX !== 0) return false
  const wd = e.wheelDeltaY ?? 0
  return Math.abs(e.deltaY) >= 50 || (wd !== 0 && wd % 120 === 0)
}

export function createWheel(): (e: Wheel) => WheelMove {
  let swipeUntil = 0
  return (e) => {
    // read deltaMode first: Firefox reports lines only if it is read before the deltas
    const mode = e.deltaMode
    // browsers send a pinch as ctrl + wheel
    if (e.ctrlKey) return { zoom: Math.exp(-Math.max(-25, Math.min(25, e.deltaY)) / 100) }
    if (mode === 0 && (e.timeStamp < swipeUntil || !isNotch(e))) {
      swipeUntil = e.timeStamp + GESTURE_MS
      return { x: e.deltaX, y: e.deltaY }
    }
    return { zoom: e.deltaY > 0 ? 0.9 : 1.1 }
  }
}

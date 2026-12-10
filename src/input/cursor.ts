// Target cursor / camera by keyboard or pad (uCommandHandlers chCurU_p..., uUtils
// updateCursorMovementDelta, hwengine.pas handlePositionUpdate): screen pixels per frame.
import type { Action } from "./actions.ts"

export const CURSOR_SPEED = 10 // uConsts cameraKeyboardSpeed
export const CURSOR_SPEED_SLOW = 3 // cameraKeyboardSpeedSlow, with the precise key held
const FRAME_MS = 1000 / 60

export type CursorKey = "curUp" | "curDown" | "curLeft" | "curRight"
export const isCursorKey = (a: Action): a is CursorKey => a.startsWith("cur")

// screen px to move after dtMs given the held cursor keys
export function cursorDelta(
  held: ReadonlySet<CursorKey>,
  precise: boolean,
  dtMs: number,
): { x: number; y: number } {
  const step = (precise ? CURSOR_SPEED_SLOW : CURSOR_SPEED) * (dtMs / FRAME_MS)
  return {
    x: (Number(held.has("curRight")) - Number(held.has("curLeft"))) * step,
    y: (Number(held.has("curDown")) - Number(held.has("curUp"))) * step,
  }
}

// -1 / 0 / 1: cursor within `edge` px of either side of a span of `size` px
export function edgeDir(pos: number, size: number, edge: number): number {
  if (pos < edge) return -1
  return pos > size - edge ? 1 : 0
}

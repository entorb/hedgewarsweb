// Target cursor / camera by keyboard or pad (uCommandHandlers chCurU_p..., uUtils
// updateCursorMovementDelta, hwengine.pas handlePositionUpdate): screen pixels per frame.
import type { Action } from "./actions.ts"

export const CURSOR_SPEED = 10 // uConsts cameraKeyboardSpeed
export const CURSOR_SPEED_SLOW = 3 // cameraKeyboardSpeedSlow, with the precise key held
const FRAME_MS = 1000 / 60

export type CursorKey = "curUp" | "curDown" | "curLeft" | "curRight"
export const isCursorKey = (a: Action): a is CursorKey => a.startsWith("cur")

export const STICK_SPEED = 6 // px per frame at full right-stick deflection
export const STICK_SLOW = 0.3 // factor while precise is held
export interface Vec {
  x: number
  y: number
}

// digital cursor keys as a -1..1 vector
export const keyVector = (held: ReadonlySet<CursorKey>): Vec => ({
  x: Number(held.has("curRight")) - Number(held.has("curLeft")),
  y: Number(held.has("curDown")) - Number(held.has("curUp")),
})

// screen px to move after dtMs for a -1..1 vector: keys (10 / 3 px per frame) or stick (analog, max 6)
export function cursorDelta(vec: Vec, precise: boolean, dtMs: number, stick = false): Vec {
  const fast = stick ? STICK_SPEED : CURSOR_SPEED
  const slow = stick ? STICK_SPEED * STICK_SLOW : CURSOR_SPEED_SLOW
  const step = (precise ? slow : fast) * (dtMs / FRAME_MS)
  return { x: vec.x * step, y: vec.y * step }
}

// -1 / 0 / 1: cursor within `edge` px of either side of a span of `size` px
export function edgeDir(pos: number, size: number, edge: number): number {
  if (pos < edge) return -1
  return pos > size - edge ? 1 : 0
}

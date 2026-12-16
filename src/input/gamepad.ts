import type { Action } from "./actions.ts"

import { isDoubleTap } from "./doubleTap.ts"

// raw pad layer shared with menu focus navigation (padNav); the game remaps in createGamepad
export type PadInput =
  | Action
  | "back"
  | "pause"
  | "weapPrev"
  | "weapNext"
  | "dUp"
  | "dDown"
  | "dLeft"
  | "dRight"

const DEADZONE = 0.5
// analog cursor: small dead zone, speed ramps over the rest of the travel
const STICK_DEADZONE = 0.15
// standard mapping: A=0 B=1 X=2 Y=3 LB=4 RB=5 LT=6 RT=7 Back=8 Start=9 L3=10 R3=11, d-pad 12..15
const buttonInputs: Record<number, PadInput> = {
  0: "jump",
  1: "back",
  2: "attack",
  3: "ammoMenu",
  4: "weapPrev",
  5: "weapNext",
  6: "precise",
  8: "switch",
  9: "pause",
  11: "findHog",
  12: "dUp",
  13: "dDown",
  14: "dLeft",
  15: "dRight",
}

export interface PadSnapshot {
  buttons: readonly boolean[]
  axes: readonly number[]
}

// digital inputs held right now (buttons, d-pad, left stick past the deadzone)
export function heldInputs(pad: PadSnapshot): Set<PadInput> {
  const held = new Set<PadInput>()
  pad.buttons.forEach((down, i) => {
    const input = buttonInputs[i]
    if (down && input) held.add(input)
  })
  const [x = 0, y = 0] = pad.axes
  if (x < -DEADZONE) held.add("left")
  if (x > DEADZONE) held.add("right")
  if (y < -DEADZONE) held.add("up")
  if (y > DEADZONE) held.add("down")
  return held
}

// right stick (target cursor / camera) as a vector with magnitude 0..1: radial deadzone, rescaled
export function stickVector(pad: PadSnapshot): { x: number; y: number } {
  const [, , rx = 0, ry = 0] = pad.axes
  const mag = Math.hypot(rx, ry)
  if (mag <= STICK_DEADZONE) return { x: 0, y: 0 }
  const k = Math.min(1, (mag - STICK_DEADZONE) / (1 - STICK_DEADZONE)) / mag
  return { x: rx * k, y: ry * k }
}

// the strongest right stick of all connected pads
export function padStick(): { x: number; y: number } {
  let best = { x: 0, y: 0 }
  for (const p of navigator.getGamepads?.() ?? []) {
    if (!p?.connected) continue
    const v = stickVector({ buttons: [], axes: p.axes })
    if (Math.hypot(v.x, v.y) > Math.hypot(best.x, best.y)) best = v
  }
  return best
}

// down/up transitions between two polls
export function padEdges(
  prev: ReadonlySet<PadInput>,
  next: ReadonlySet<PadInput>,
): { input: PadInput; down: boolean }[] {
  const edges: { input: PadInput; down: boolean }[] = []
  for (const input of next) if (!prev.has(input)) edges.push({ input, down: true })
  for (const input of prev) if (!next.has(input)) edges.push({ input, down: false })
  return edges
}

// all connected pads act as one: union of their held inputs
export function padsHeld(): Set<PadInput> {
  const held = new Set<PadInput>()
  for (const p of navigator.getGamepads?.() ?? []) {
    if (p?.connected) {
      for (const input of heldInputs({ buttons: p.buttons.map((b) => b.pressed), axes: p.axes })) {
        held.add(input)
      }
    }
  }
  return held
}

interface PadHandlers {
  emit: (action: Action, down: boolean) => void
  pause: () => void
  back: () => boolean // true: B was consumed (closed the weapon menu)
  menuOpen: () => boolean // weapon menu open: d-pad navigates it
  choosingTarget: () => boolean // target weapon selected, no target put yet
  weapon: (step: 1 | -1) => void // previous/next usable weapon
  timer: (step: number) => void // fuse timer: 0 = cycle 1..5 s, else step clamped to 1..5
}

// press → action held until release, or undefined for a one-shot effect
type Press = (h: PadHandlers) => Action | undefined
const effect =
  (f: (h: PadHandlers) => void): Press =>
  (h) => {
    f(h)
  }
const menuOr =
  (dir: Action, other: Press): Press =>
  (h) =>
    h.menuOpen() ? dir : other(h)
const presses: Partial<Record<PadInput, Press>> = {
  pause: effect((h) => h.pause()),
  back: effect((h) => {
    if (!h.back()) h.timer(0)
  }),
  weapPrev: effect((h) => h.weapon(-1)),
  weapNext: effect((h) => h.weapon(1)),
  dLeft: menuOr(
    "left",
    effect((h) => h.timer(-1)),
  ),
  dRight: menuOr(
    "right",
    effect((h) => h.timer(1)),
  ),
  dUp: menuOr("up", () => "zoomIn"),
  dDown: menuOr("down", () => "zoomOut"),
}

// poll once per frame; muted (menu open): only releases are sent, so no key stays held and a
// button held while closing the menu does not fire on resume
export function createGamepad(handlers: PadHandlers): (muted?: boolean, now?: number) => void {
  let prev: Set<PadInput> = new Set()
  const held = new Map<PadInput, Action>() // pressed input → action to release
  let lastJump = Number.NEGATIVE_INFINITY
  // A: put the target while choosing one, double-tap = high jump
  const jump = (now: number): Action => {
    if (handlers.choosingTarget()) return "put"
    if (!handlers.menuOpen() && isDoubleTap(lastJump, now)) {
      lastJump = Number.NEGATIVE_INFINITY
      return "backjump"
    }
    lastJump = now
    return "jump"
  }
  const press = (input: PadInput, now: number): Action | undefined => {
    if (input === "jump") return jump(now)
    const p = presses[input]
    return p ? p(handlers) : (input as Action) // presses holds every non-Action input
  }
  return (muted = false, now = performance.now()) => {
    const next = padsHeld()
    for (const { input, down } of padEdges(prev, next)) {
      let action: Action | undefined
      if (!down) {
        action = held.get(input)
      } else if (!muted) {
        action = press(input, now)
      }
      if (action === undefined) continue
      if (down) held.set(input, action)
      else held.delete(input)
      handlers.emit(action, down)
    }
    prev = next
  }
}

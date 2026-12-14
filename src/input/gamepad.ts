import type { Action } from "./actions.ts"

export type PadInput = Action | "pause" | "slotPrev" | "slotNext" | "timerNext"

const DEADZONE = 0.5
// standard mapping: A=0 B=1 X=2 Y=3 LB=4 RB=5 LT=6 RT=7 Back=8 Start=9 L3=10 R3=11, d-pad 12..15
const buttonInputs: Record<number, PadInput> = {
  0: "jump",
  1: "backjump",
  2: "attack",
  3: "ammoMenu",
  4: "slotPrev",
  5: "slotNext",
  6: "precise",
  7: "put",
  8: "switch",
  9: "pause",
  10: "findHog",
  11: "timerNext",
  12: "up",
  13: "down",
  14: "left",
  15: "right",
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
  const [, , rx = 0, ry = 0] = pad.axes // right stick: target cursor / camera
  if (rx < -DEADZONE) held.add("curLeft")
  if (rx > DEADZONE) held.add("curRight")
  if (ry < -DEADZONE) held.add("curUp")
  if (ry > DEADZONE) held.add("curDown")
  return held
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
  curSlot: () => number // current hog's weapon slot 1..10, 0 = none
  timer: () => void // cycle fuse timer 1..5 s (engine timer_u)
}

// next slot 1..10 from the current one (0 = none: next → 1, prev → 10)
export function nextSlot(cur: number, step: number): number {
  const base = cur || (step > 0 ? 10 : 1)
  return ((base + step - 1 + 10) % 10) + 1
}

type Press = (h: PadHandlers, cycle: (step: number) => void) => void
// pad-only inputs: act on press, nothing on release
const pressOnly: Partial<Record<PadInput, Press>> = {
  pause: (h) => h.pause(),
  timerNext: (h) => h.timer(),
  slotPrev: (_, cycle) => cycle(-1),
  slotNext: (_, cycle) => cycle(1),
}

// slotPrev/slotNext cycle slot1..10 (repeat press = next weapon in slot)
function dispatch(
  handlers: PadHandlers,
  cycle: (step: number) => void,
  input: PadInput,
  down: boolean,
): void {
  const press = pressOnly[input]
  if (press) {
    if (down) press(handlers, cycle)
    return
  }
  if (input === "backjump" && down && handlers.back()) return
  handlers.emit(input as Action, down) // pressOnly holds every non-Action input
}

// LT held: LB/RB zoom instead of cycling slots, L3 resets zoom (no free buttons left)
const withPrecise: Partial<Record<PadInput, PadInput>> = {
  slotPrev: "zoomOut",
  slotNext: "zoomIn",
  findHog: "zoomReset",
}

// poll once per frame; muted (menu open): only releases are sent, so no key stays held and a
// button held while closing the menu does not fire on resume
export function createGamepad(handlers: PadHandlers): (muted?: boolean) => void {
  let prev: Set<PadInput> = new Set()
  const cycle = (step: number): void => {
    const slot = nextSlot(handlers.curSlot(), step)
    handlers.emit(`slot${slot as 1}`, true)
    handlers.emit(`slot${slot as 1}`, false)
  }
  return (muted = false) => {
    const next = padsHeld()
    for (const { input, down } of padEdges(prev, next)) {
      const zoom = next.has("precise") ? withPrecise[input] : undefined
      if (!(muted && down)) dispatch(handlers, cycle, zoom ?? input, down)
    }
    prev = next
  }
}

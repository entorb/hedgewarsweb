import type { Action } from "./actions.ts"

export type PadInput = Action | "pause" | "slotPrev" | "slotNext"

const DEADZONE = 0.5
// standard mapping: A=0 B=1 X=2 Y=3 LB=4 RB=5 Start=9, d-pad 12..15
const buttonInputs: Record<number, PadInput> = {
  0: "jump",
  1: "backjump",
  2: "attack",
  3: "ammoMenu",
  4: "slotPrev",
  5: "slotNext",
  7: "put",
  9: "pause",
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

export function firstPad(): PadSnapshot | undefined {
  const pad = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.connected)
  return pad ? { buttons: pad.buttons.map((b) => b.pressed), axes: pad.axes } : undefined
}

interface PadHandlers {
  emit: (action: Action, down: boolean) => void
  pause: () => void
  back: () => boolean // true: B was consumed (closed the weapon menu)
  curSlot: () => number // current hog's weapon slot 1..10, 0 = none
}

// next slot 1..10 from the current one (0 = none: next → 1, prev → 10)
export function nextSlot(cur: number, step: number): number {
  const base = cur || (step > 0 ? 10 : 1)
  return ((base + step - 1 + 10) % 10) + 1
}

// slotPrev/slotNext cycle slot1..10 (repeat press = next weapon in slot)
function dispatch(
  handlers: PadHandlers,
  cycle: (step: number) => void,
  input: PadInput,
  down: boolean,
): void {
  if (input === "pause" || input === "slotPrev" || input === "slotNext") {
    if (!down) return
    if (input === "pause") handlers.pause()
    else cycle(input === "slotNext" ? 1 : -1)
    return
  }
  if (input === "backjump" && down && handlers.back()) return
  handlers.emit(input, down)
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
    const pad = firstPad()
    const next = pad ? heldInputs(pad) : new Set<PadInput>()
    for (const { input, down } of padEdges(prev, next)) {
      if (!(muted && down)) dispatch(handlers, cycle, input, down)
    }
    prev = next
  }
}

// Action layer (PLAN.md §3.3): input sources (keyboard now, touch/gamepad later) emit action names;
// mapping actions to engine commands belongs to the engine command port (PLAN.md §11).
type Digit = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10

export type Action =
  | "left"
  | "right"
  | "up"
  | "down"
  | "precise"
  | "jump"
  | "backjump"
  | "attack"
  | "switch"
  | "ammoMenu"
  | "zoomIn"
  | "zoomOut"
  | `slot${Digit}`
  | `timer${1 | 2 | 3 | 4 | 5}`

// KeyboardEvent.code → action. Stored per team later (Team.Binds).
export type Binds = Readonly<Record<string, Action>>

const fKeys = Object.fromEntries(
  Array.from({ length: 10 }, (_, i) => [`F${i + 1}`, `slot${i + 1}` as Action]),
)
const timerKeys = Object.fromEntries(
  Array.from({ length: 5 }, (_, i) => [`Digit${i + 1}`, `timer${i + 1}` as Action]),
)

export const defaultBinds: Binds = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
  ShiftLeft: "precise",
  Enter: "jump",
  Backspace: "backjump",
  Space: "attack",
  Tab: "switch",
  Equal: "zoomIn",
  Minus: "zoomOut",
  ...fKeys,
  ...timerKeys,
}

export type ActionListener = (action: Action, down: boolean) => void

// Turns raw key down/up into action start/stop: ignores unbound keys and auto-repeat,
// stops an action only when its last held key is released.
export function createActionInput(binds: Binds, emit: ActionListener) {
  const held = new Map<Action, Set<string>>()
  return (code: string, down: boolean): void => {
    const action = binds[code]
    if (!action) return
    let keys = held.get(action)
    if (!keys) {
      keys = new Set()
      held.set(action, keys)
    }
    const wasActive = keys.size > 0
    if (down) keys.add(code)
    else keys.delete(code)
    if (wasActive !== keys.size > 0) emit(action, down)
  }
}

// Browser keyboard source; returns detach function.
export function attachKeyboard(target: EventTarget, onKey: (code: string, down: boolean) => void) {
  const handler = (e: Event): void => {
    const k = e as KeyboardEvent
    if (k.repeat) return
    onKey(k.code, k.type === "keydown")
  }
  target.addEventListener("keydown", handler)
  target.addEventListener("keyup", handler)
  return (): void => {
    target.removeEventListener("keydown", handler)
    target.removeEventListener("keyup", handler)
  }
}

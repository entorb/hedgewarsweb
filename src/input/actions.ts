// Action layer (DONE.md §3.3): input sources (keyboard now, touch/gamepad later) emit action names;
// mapping actions to engine commands belongs to the engine command port (DONE.md §11).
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
  | "curUp"
  | "curDown"
  | "curLeft"
  | "curRight"
  | "put"
  | "zoomReset"
  | "findHog"
  | "hideBars"
  | "rotateTags"
  | "mute"
  | "volUp"
  | "volDown"
  | "gearInfo"
  | "mission"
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
  ShiftRight: "ammoMenu", // web addition: binds.cpp has ammomenu on the right mouse button only
  KeyE: "ammoMenu", // web addition: for keyboards/browsers where Right Shift does not arrive
  Enter: "jump",
  Backspace: "backjump",
  Space: "attack",
  Tab: "switch",
  Equal: "zoomIn",
  Minus: "zoomOut",
  // binds.cpp: +cur_u/d/l/r = keypad 8/2/4/6; "put" is the left mouse button there, KeyP is a web addition
  Numpad8: "curUp",
  Numpad2: "curDown",
  Numpad4: "curLeft",
  Numpad6: "curRight",
  KeyP: "put",
  // binds.cpp / InitDefaultBinds: rotmask, rottags, +mission, gearinfo, findhh, volume keys
  // (mousem zoomreset has no key there; Digit0 is no timer, the timers are 1-5)
  Delete: "hideBars",
  Home: "rotateTags",
  KeyM: "mission",
  KeyO: "gearInfo",
  KeyH: "findHog",
  KeyV: "zoomReset", // web addition: the middle mouse button also resets
  Digit0: "volUp",
  Digit9: "volDown",
  Digit8: "mute",
  ...fKeys,
  ...timerKeys,
}

export type ActionListener = (action: Action, down: boolean) => void

// Turns raw key down/up into action start/stop: ignores unbound keys and auto-repeat,
// stops an action only when its last held key is released.
// returns whether the key is bound (the caller then suppresses the browser default, e.g. F5 reload)
export function createActionInput(getBinds: () => Binds, emit: ActionListener) {
  const held = new Map<Action, Set<string>>()
  // action each held key started: a rebind while held must still release it
  const pressedAs = new Map<string, Action>()
  return (code: string, down: boolean): boolean => {
    const action = down ? getBinds()[code] : pressedAs.get(code)
    if (!down) pressedAs.delete(code)
    if (!action) return getBinds()[code] !== undefined
    if (down) pressedAs.set(code, action)
    let keys = held.get(action)
    if (!keys) {
      keys = new Set()
      held.set(action, keys)
    }
    const wasActive = keys.size > 0
    if (down) keys.add(code)
    else keys.delete(code)
    if (wasActive !== keys.size > 0) emit(action, down)
    return true
  }
}

// Browser keyboard source; returns detach function. Losing focus (blur, tab switch) releases
// every held key, since the matching keyup never arrives.
export function attachKeyboard(
  target: EventTarget,
  onKey: (code: string, down: boolean) => unknown, // true: key is bound
) {
  const pressed = new Set<string>()
  const bound = new Set<string>() // keys whose default (F5 reload, Tab focus) is suppressed
  const handler = (e: Event): void => {
    const k = e as KeyboardEvent
    // some setups report the right Shift with the left one's code
    const code = k.key === "Shift" && k.location === 2 ? "ShiftRight" : k.code
    if (!k.repeat) {
      const down = k.type === "keydown"
      if (down) pressed.add(code)
      else pressed.delete(code)
      if (onKey(code, down) === true) bound.add(code)
      else bound.delete(code)
    }
    if (bound.has(code)) k.preventDefault()
  }
  const releaseAll = (): void => {
    for (const code of pressed) {
      pressed.delete(code)
      onKey(code, false)
    }
  }
  target.addEventListener("keydown", handler)
  target.addEventListener("keyup", handler)
  target.addEventListener("blur", releaseAll)
  return (): void => {
    target.removeEventListener("keydown", handler)
    target.removeEventListener("keyup", handler)
    target.removeEventListener("blur", releaseAll)
  }
}

const heldActions = new Set<Action>(["left", "right", "up", "down", "precise", "attack"])
const pressActions: Partial<Record<Action, string>> = {
  jump: "ljump",
  backjump: "hjump",
  switch: "switch",
  ammoMenu: "ammomenu",
}

// Action → engine command (QTfrontend binds.cpp: "+left"/"-left", "ljump", "slot 1", "timer 3").
// null: no engine command (view-only action, or key release of a one-shot command).
export function actionCommand(action: Action, down: boolean): string | null {
  if (heldActions.has(action)) return `${down ? "+" : "-"}${action}`
  if (!down) return null
  // slot 10 is "slot :" (chSlot: char code - 49)
  if (action.startsWith("slot")) return `slot ${String.fromCodePoint(48 + Number(action.slice(4)))}`
  if (action.startsWith("timer")) return `timer ${action.slice(5)}`
  return pressActions[action] ?? null
}

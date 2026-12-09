// Read-only controls reference (web: fixed keys, no rebinding): settings page, controls overlay.
import { type Action, defaultBinds } from "./actions.ts"

export interface ControlRow {
  label: string
  keys: string
  pad: string // gamepad glyphs, "" = none
}

export interface ControlTab {
  name: string
  rows: ControlRow[]
}

const named: Readonly<Record<string, string>> = {
  ShiftLeft: "Left Shift",
  ShiftRight: "Right Shift",
  ArrowLeft: "←",
  ArrowRight: "→",
  ArrowUp: "↑",
  ArrowDown: "↓",
  Equal: "=",
  Minus: "-",
}

// KeyboardEvent.code → what is printed on the key (US layout)
export function keyLabel(code: string): string {
  if (named[code]) return named[code]
  if (code.startsWith("Digit") || code.startsWith("Key"))
    return code.slice(code.startsWith("Key") ? 3 : 5)
  return code
}

const keysOf = (action: Action): string[] =>
  Object.keys(defaultBinds)
    .filter((k) => defaultBinds[k] === action)
    .map(keyLabel)

// several actions with one key each (slot1..slot10) print as a range "F1–F10"
function keysText(actions: readonly Action[]): string {
  const keys = actions.map(keysOf)
  if (actions.length > 2) return `${keys[0]?.[0]}–${keys.at(-1)?.[0]}`
  return keys.flat().join(" / ")
}

const range = <P extends string>(prefix: P, n: number) =>
  Array.from({ length: n }, (_, i) => `${prefix}${i + 1}` as Action)

type RowDef = readonly [label: string, actions: readonly Action[] | string, pad?: string]

const tabs: readonly (readonly [string, readonly RowDef[]])[] = [
  [
    "Move",
    [
      ["Walk", ["left", "right"], "Stick / D-pad"],
      ["Jump", ["jump"], "A"],
      ["Back jump", ["backjump"], "B"],
      ["Switch hedgehog", ["switch"]],
    ],
  ],
  [
    "Weapons",
    [
      ["Weapon menu", ["ammoMenu"], "Y"],
      ["Weapon menu", "Right-click"],
      ["Weapon slot", range("slot", 10), "LB / RB"],
      ["Timer (seconds)", range("timer", 5)],
    ],
  ],
  [
    "Aim & fire",
    [
      ["Aim", ["up", "down"], "Stick / D-pad"],
      ["Precise aim / walk", ["precise"]],
      ["Fire (hold for power)", ["attack"], "X"],
      ["Choose target", "Click"],
    ],
  ],
  [
    "Camera",
    [
      ["Zoom in / out", ["zoomIn", "zoomOut"]],
      ["Zoom", "Mouse wheel"],
      ["Move camera", "Drag"],
      ["Pause menu", "Escape", "Start"],
    ],
  ],
]

export const controlTabs: readonly ControlTab[] = tabs.map(([name, rows]) => ({
  name,
  rows: rows.map(([label, a, pad]) => ({
    label,
    keys: typeof a === "string" ? a : keysText(a),
    pad: pad ?? "",
  })),
}))

export const controlActions = (): Set<Action> =>
  new Set(tabs.flatMap(([, rows]) => rows.flatMap(([, a]) => (typeof a === "string" ? [] : a))))

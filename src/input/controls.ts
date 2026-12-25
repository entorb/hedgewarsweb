// Controls reference for a bind map: controls overlay (rebinding lives in ui/bindsEditor.ts).
import { i18n } from "../data/i18n.ts"
import { type Action, type Binds, defaultBinds } from "./actions.ts"
import { keysFor } from "./binds.ts"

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
  if (named[code]) return i18n(named[code])
  if (code.startsWith("Digit") || code.startsWith("Key"))
    return code.slice(code.startsWith("Key") ? 3 : 5)
  return code
}

// several actions with one key each (slot1..slot10) print as a range "F1–F10" (rebound: a list)
function keysText(binds: Binds, actions: readonly Action[]): string {
  const keys = actions.map((a) => keysFor(binds, a).map(keyLabel))
  if (actions.length <= 4) return keys.flat().join(" / ") || "–"
  const plain = actions.every((a) => keysFor(defaultBinds, a).join() === keysFor(binds, a).join())
  return plain ? `${keys[0]?.[0]}–${keys.at(-1)?.[0]}` : keys.map((k) => k[0] ?? "–").join(" ")
}

const range = <P extends string>(prefix: P, n: number) =>
  Array.from({ length: n }, (_, i) => `${prefix}${i + 1}` as Action)

type RowDef = readonly [label: string, actions: readonly Action[] | string, pad?: string]

const tabs: readonly (readonly [string, readonly RowDef[]])[] = [
  [
    "Move",
    [
      ["Walk", ["left", "right"], "Left stick"],
      ["Jump", ["jump"], "A"],
      ["Back jump", ["backjump"], "RT"],
      ["Switch hedgehog (Switch Hedgehog utility active)", ["switch"], "Select"],
    ],
  ],
  [
    "Weapons",
    [
      ["Weapon menu", ["ammoMenu"], "Y"],
      ["Weapon menu", "Right-click"],
      ["Weapon slot", range("slot", 10)],
      ["Next / previous weapon", "–", "RB / LB"],
      ["Timer (seconds)", range("timer", 5), "B / D-pad ← →"],
    ],
  ],
  [
    "Aim & fire",
    [
      ["Aim", ["up", "down"], "Left stick"],
      ["Precise aim / walk", ["precise"], "LT"],
      ["Fire (hold for power)", ["attack"], "X"],
      ["Choose target", "Click"],
      ["Move target / camera", ["curUp", "curDown", "curLeft", "curRight"], "Right stick"],
      ["Put target", ["put"], "A"],
    ],
  ],
  [
    "Camera",
    [
      ["Zoom in / out", ["zoomIn", "zoomOut"], "D-pad ↑ ↓"],
      ["Zoom", "Mouse wheel / trackpad pinch"],
      ["Reset zoom", ["zoomReset"]],
      ["Find hedgehog / auto camera", ["findHog"], "R3"],
      ["Move camera", "Drag, two-finger swipe, mouse / finger at screen edge", "Right stick"],
      ["Pause menu", "Escape", "Start"],
    ],
  ],
  [
    "Display",
    [
      ["Show mission (hold)", ["mission"]],
      ["Hide team bars (+ Precise + Switch: all)", ["hideBars"]],
      ["Hog tags (+ Precise: cycle, + Switch: transparent)", ["rotateTags"]],
      ["Gear info", ["gearInfo"]],
      ["Volume up / down (+ Precise: fine)", ["volUp", "volDown"]],
      ["Mute", ["mute"]],
    ],
  ],
]

export const controlTabs = (binds: Binds = defaultBinds): ControlTab[] =>
  tabs.map(([name, rows]) => ({
    name: i18n(name),
    rows: rows.map(([label, a, pad]) => ({
      label: i18n(label),
      keys: typeof a === "string" ? i18n(a) : keysText(binds, a),
      pad: i18n(pad ?? ""),
    })),
  }))

export const controlActions = (): Set<Action> =>
  new Set(tabs.flatMap(([, rows]) => rows.flatMap(([, a]) => (typeof a === "string" ? [] : a))))

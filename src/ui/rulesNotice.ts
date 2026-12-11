// Game rules notice (web addition): the start-of-game goals (render/goals.ts) as a modal dialog
// that only an OK press closes, so players read it. Game.update pauses while it is open.

import type { Mission } from "../render/goals.ts"
import { isControlsOpen } from "./controlsOverlay.ts"
import { button, el } from "./dom.ts"

let close: (() => void) | null = null

export const isRulesOpen = (): boolean => close !== null

export const closeRules = (): void => close?.()

export function openRules(m: Mission): void {
  const ui = document.getElementById("ui")
  if (close || !ui) return
  const ok = button("OK", closeRules, { class: "primary" })
  const box = el(
    "section",
    { class: "menu rules-notice", role: "dialog", "aria-modal": "true", "aria-label": m.caption },
    el("h1", {}, m.caption),
    el("p", {}, m.subcaption),
    el("ul", {}, ...m.lines.map((l) => el("li", {}, l))),
    ok,
  )
  // game keys stay blocked; Enter/Space still activate the focused OK button (default action)
  const onKey = (e: KeyboardEvent): void => {
    if (!isControlsOpen()) e.stopImmediatePropagation() // the controls overlay handles its own keys
  }
  for (const t of ["keydown", "keyup"] as const) globalThis.addEventListener(t, onKey, true)
  close = () => {
    for (const t of ["keydown", "keyup"] as const) globalThis.removeEventListener(t, onKey, true)
    box.remove()
    close = null
  }
  ui.append(box)
  ok.focus()
}

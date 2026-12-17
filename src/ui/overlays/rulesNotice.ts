// Game rules notice (web addition): the start-of-game goals (render/goals.ts) as a modal dialog
// that only an OK press closes, so players read it. Game.update pauses while it is open.

import { i18n } from "../../data/i18n.ts"
import type { Mission } from "../../data/mission.ts"
import { overlays } from "../../data/overlays.ts"
import { button, el } from "../core/dom.ts"
import { quietFocus } from "../core/menuAudio.ts"
import { isControlsOpen, openControls } from "./controlsOverlay.ts"

let close: (() => void) | null = null

export const closeRules = (): void => close?.()

export function openRules(m: Mission | null, info: readonly string[] = []): void {
  const ui = document.getElementById("ui")
  if (close || !ui) return
  const title = m?.caption ?? i18n("Rules")
  const ok = button("OK", closeRules, { class: "primary" })
  const box = el(
    "section",
    { class: "menu rules-notice", role: "dialog", "aria-modal": "true", "aria-label": title },
    el("h1", {}, title),
    ...(m ? [el("p", {}, m.subcaption), el("ul", {}, ...m.lines.map((l) => el("li", {}, l)))] : []),
    el("p", { class: "rules-info" }, info.join(" · ")),
    button(i18n("Controls"), openControls),
    ok,
  )
  // game keys stay blocked; Enter/Space still activate the focused OK button (default action)
  const onKey = (e: KeyboardEvent): void => {
    if (!isControlsOpen()) e.stopImmediatePropagation() // the controls overlay handles its own keys
  }
  for (const t of ["keydown", "keyup"] as const) globalThis.addEventListener(t, onKey, true)
  overlays.rules = true
  close = () => {
    for (const t of ["keydown", "keyup"] as const) globalThis.removeEventListener(t, onKey, true)
    box.remove()
    close = null
    overlays.rules = false
  }
  ui.append(box)
  quietFocus(ok)
}

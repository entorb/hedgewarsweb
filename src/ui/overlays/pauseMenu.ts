// Pause menu (web addition): Escape while the weapon menu is closed. Local pause only:
// Game.update stops ticking while it is open. Game keys are blocked like in controlsOverlay.

import data from "virtual:hw-data"
import { i18n } from "../../data/i18n.ts"
import { overlays } from "../../data/overlays.ts"
import { saveSettings, setSetting } from "../../data/settings.ts"
import { voiceOptions } from "../../data/teams.ts"
import { button, el, input, reportButton, select } from "../core/dom.ts"
import { quietFocus } from "../core/menuAudio.ts"
import { toggleFullscreen } from "../core/settings.ts"
import { state } from "../core/state.ts"
import { closeControls, isControlsOpen, openControls } from "./controlsOverlay.ts"

let close: (() => void) | null = null

export const closePause = (): void => close?.()

export interface PauseTeam {
  name: string
  voice: string
  setVoice: (voice: string) => void
}

const voiceFields = (teams: readonly PauseTeam[]): HTMLElement =>
  el(
    "fieldset",
    {},
    el("legend", {}, i18n("Voice")),
    ...teams.map((t) => select(t.name, voiceOptions(data.voices), t.voice, t.setVoice)),
  )

export function openPause(onQuit: () => void, teams: readonly PauseTeam[]): void {
  const ui = document.getElementById("ui")
  if (close || !ui) return
  globalThis.dispatchEvent(new Event("blur"))
  const resume = button(i18n("Resume"), closePause, { class: "primary" })
  const box = el(
    "section",
    { class: "menu", role: "dialog", "aria-modal": "true", "aria-label": i18n("Paused") },
    el("h1", {}, i18n("Paused")),
    resume,
    button(i18n("Controls"), openControls),
    input(
      i18n("Volume"),
      String(state.settings.volume),
      (v) => {
        setSetting("volume", Number(v))
        void saveSettings()
      },
      { type: "range", min: 0, max: 100 },
    ),
    voiceFields(teams),
    button(i18n("Fullscreen"), toggleFullscreen, { disabled: !document.fullscreenEnabled }),
    reportButton(),
    button(i18n("Quit to menu"), () => {
      closePause()
      closeControls()
      onQuit()
    }),
  )
  const onKey = (e: KeyboardEvent): void => {
    if (isControlsOpen()) return // the controls overlay handles its own keys
    e.stopImmediatePropagation()
    // !repeat: the held Escape that opened the menu must not close it again
    if (e.type === "keydown" && e.key === "Escape" && !e.repeat) closePause()
  }
  for (const t of ["keydown", "keyup"] as const) globalThis.addEventListener(t, onKey, true)
  overlays.pause = true
  close = () => {
    for (const t of ["keydown", "keyup"] as const) globalThis.removeEventListener(t, onKey, true)
    box.remove()
    close = null
    overlays.pause = false
  }
  ui.append(box)
  quietFocus(resume)
}

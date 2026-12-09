// Settings (QTfrontend/ui/page/pageoptions.cpp subset): audio, quality, fullscreen, controls.

import { controlTabs } from "../input/controls.ts"
import { applyVolume } from "../render/sound.ts"
import { controlRows } from "./controlsOverlay.ts"
import { button, checkbox, el, input, show } from "./dom.ts"
import { applyUiScale, saveSettings, state } from "./state.ts"

// web: fixed keys, shown read-only (original pageoptions.cpp has a key editor)
function controlsFieldset(): HTMLElement {
  return el(
    "fieldset",
    { class: "binds" },
    el("legend", {}, "Controls"),
    ...controlTabs.flatMap((tab) => [el("h2", {}, tab.name), ...controlRows(tab)]),
  )
}

// fullscreenchange also covers Esc: the flag follows the real state
export function restoreFullscreen(): void {
  document.addEventListener("fullscreenchange", () => {
    state.settings.fullscreen = !!document.fullscreenElement
    void saveSettings()
  })
  if (!(state.settings.fullscreen && document.fullscreenEnabled)) return
  const ac = new AbortController()
  // stop listening only once fullscreen is granted: a rejected request keeps the retry path
  const enter = (): void => {
    void document.documentElement.requestFullscreen().then(
      () => ac.abort(),
      () => undefined,
    )
  }
  document.addEventListener("pointerdown", enter, { signal: ac.signal })
  document.addEventListener("keydown", enter, { signal: ac.signal })
}

export function toggleFullscreen(): void {
  if (document.fullscreenElement) void document.exitFullscreen()
  else void document.documentElement.requestFullscreen().catch(() => undefined)
}

export function showSettings(onBack: () => void): void {
  const s = state.settings
  const changed = (): void => {
    void saveSettings()
  }
  show(
    el(
      "section",
      { class: "menu wide", "aria-label": "Settings" },
      el("h1", {}, "Settings"),
      el(
        "div",
        { class: "columns" },
        el(
          "fieldset",
          {},
          el("legend", {}, "Game"),
          input(
            "Volume",
            String(s.volume),
            (v) => {
              s.volume = Number(v)
              applyVolume()
              changed()
            },
            { type: "range", min: 0, max: 100 },
          ),
          checkbox("Sound", s.sound, (v) => {
            s.sound = v
            changed()
          }),
          checkbox("Music", s.music, (v) => {
            s.music = v
            changed()
          }),
          checkbox("Half resolution land (less memory)", s.halfResLand, (v) => {
            s.halfResLand = v
            changed()
          }),
          input(
            "UI scale",
            String(s.uiScale),
            (v) => {
              s.uiScale = Number(v)
              applyUiScale()
              changed()
            },
            { type: "range", min: 0.75, max: 1.5, step: 0.05 },
          ),
          checkbox("Colorblind-safe team colors", s.colorblind, (v) => {
            s.colorblind = v
            changed()
          }),
          button("Toggle fullscreen", toggleFullscreen, {
            disabled: !document.fullscreenEnabled,
          }),
        ),
        controlsFieldset(),
      ),
      button("Back", onBack),
    ),
  )
}

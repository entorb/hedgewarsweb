// Settings (QTfrontend/ui/page/pageoptions.cpp subset): audio, quality, fullscreen, controls.

import { i18n } from "../data/i18n.ts"
import { defaultBinds } from "../input/actions.ts"
import { applyFps } from "../render/fps.ts"
import { applyDampen, applyVolume } from "../render/sound.ts"
import { bindsEditor } from "./bindsEditor.ts"
import { actionBar, backButton, button, checkbox, el, input, select, show } from "./dom.ts"
import { applyMenuVolume, startMenuMusic, stopMenuMusic } from "./menuAudio.ts"
import { applyUiScale, type Settings, saveSettings, state } from "./state.ts"

type BoolKey = {
  [K in keyof Required<Settings>]: Required<Settings>[K] extends boolean ? K : never
}[keyof Settings]

function controlsFieldset(): HTMLElement {
  const s = state.settings
  return el(
    "fieldset",
    {},
    el("legend", {}, i18n("Controls")),
    bindsEditor(
      () => s.binds ?? defaultBinds,
      (b) => {
        s.binds = b
        void saveSettings()
      },
    ),
  )
}

const fpsChoices = [
  ["0", i18n("Unlimited")],
  ["30", "30"],
  ["60", "60"],
  ["120", "120"],
] as const

function optionsFieldset(): HTMLElement {
  const s = state.settings
  const set =
    <K extends keyof typeof s>(key: K, after?: () => void) =>
    (v: (typeof s)[K]): void => {
      s[key] = v
      after?.()
      void saveSettings()
    }
  const flag = (label: string, key: BoolKey, after?: () => void): HTMLElement =>
    checkbox(label, s[key], set(key, after))
  return el(
    "fieldset",
    {},
    el("legend", {}, i18n("Options")),
    flag(i18n("Menu music"), "menuMusic", () => (s.menuMusic ? startMenuMusic() : stopMenuMusic())),
    flag(i18n("Menu click sounds"), "menuSounds"),
    flag(i18n("Dampen audio when losing focus"), "dampen", applyDampen),
    input(i18n("Default zoom"), String(s.zoom), (v) => set("zoom")(Number(v)), {
      type: "range",
      min: 0.5,
      max: 2,
      step: 0.1,
    }),
    select(i18n("FPS limit"), fpsChoices, String(s.fpsLimit), (v) =>
      set("fpsLimit", applyFps)(Number(v)),
    ),
    flag(i18n("Show FPS"), "showFps", applyFps),
    flag(i18n("Hog tags: name"), "tagName"),
    flag(i18n("Hog tags: health"), "tagHealth"),
    flag(i18n("Hog tags: team name"), "tagTeam"),
    flag(i18n("Tooltips"), "tooltips"),
    flag(i18n("Alternative damage display"), "altDamage"),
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
      { class: "menu wide", "aria-label": i18n("Settings") },
      el("h1", {}, i18n("Settings")),
      el(
        "div",
        { class: "columns" },
        el(
          "fieldset",
          {},
          el("legend", {}, i18n("Game")),
          input(
            i18n("Volume"),
            String(s.volume),
            (v) => {
              s.volume = Number(v)
              applyVolume()
              applyMenuVolume()
              changed()
            },
            { type: "range", min: 0, max: 100 },
          ),
          checkbox(i18n("Sound"), s.sound, (v) => {
            s.sound = v
            changed()
          }),
          checkbox(i18n("Music"), s.music, (v) => {
            s.music = v
            changed()
          }),
          checkbox(i18n("Half resolution land (less memory)"), s.halfResLand, (v) => {
            s.halfResLand = v
            changed()
          }),
          input(
            i18n("UI scale"),
            String(s.uiScale),
            (v) => {
              s.uiScale = Number(v)
              applyUiScale()
              changed()
            },
            { type: "range", min: 0.75, max: 1.5, step: 0.05 },
          ),
          checkbox(i18n("Colorblind-safe team colors"), s.colorblind, (v) => {
            s.colorblind = v
            changed()
          }),
          button(i18n("Toggle fullscreen"), toggleFullscreen, {
            disabled: !document.fullscreenEnabled,
          }),
        ),
        optionsFieldset(),
        controlsFieldset(),
      ),
      actionBar(backButton(onBack)),
    ),
  )
}

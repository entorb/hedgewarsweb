// Settings (QTfrontend/ui/page/pageoptions.cpp subset): audio, quality, fullscreen, key binds.
import { type Action, type Binds, defaultBinds } from "../input/actions.ts"
import { button, checkbox, el, input, show } from "./dom.ts"
import { saveSettings, state } from "./state.ts"

const actions = [...new Set(Object.values(defaultBinds))]

// Rebinding an action replaces its keys; a key keeps only its newest action.
export function rebind(binds: Binds, action: Action, code: string): Binds {
  const next = Object.fromEntries(
    Object.entries(binds).filter(([k, a]) => a !== action && k !== code),
  ) as Record<string, Action>
  next[code] = action
  return next
}

const keysOf = (binds: Binds, action: Action): string =>
  Object.keys(binds)
    .filter((k) => binds[k] === action)
    .join(", ") || "—"

// at most one key capture at a time: removes the pending capture listener
let stopCapture = (): void => undefined

function bindRow(action: Action, redraw: () => void): HTMLElement {
  const keys = button(
    keysOf(state.settings.binds, action),
    () => {
      stopCapture()
      const label = keys.textContent
      keys.textContent = "Press a key (Esc cancels)"
      const onKey = (e: KeyboardEvent): void => {
        e.preventDefault()
        e.stopPropagation()
        stopCapture()
        if (e.code !== "Escape") {
          state.settings.binds = rebind(state.settings.binds, action, e.code)
          void saveSettings()
        }
        redraw()
        // the redraw replaced the button: keep keyboard focus on this action's row
        document.querySelector<HTMLElement>(`[aria-label="Key for ${action}"]`)?.focus()
      }
      addEventListener("keydown", onKey, true)
      stopCapture = () => {
        removeEventListener("keydown", onKey, true)
        keys.textContent = label
        stopCapture = () => undefined
      }
    },
    { "aria-label": `Key for ${action}` },
  )
  return el("div", { class: "row" }, el("span", { class: "grow" }, action), keys)
}

function toggleFullscreen(): void {
  if (document.fullscreenElement) void document.exitFullscreen()
  else void document.documentElement.requestFullscreen().catch(() => undefined)
}

export function showSettings(onBack: () => void): void {
  const s = state.settings
  const changed = (): void => {
    void saveSettings()
  }
  const again = (): void => showSettings(onBack)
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
          button("Toggle fullscreen", toggleFullscreen, {
            disabled: !document.fullscreenEnabled,
          }),
        ),
        el(
          "fieldset",
          { class: "binds" },
          el("legend", {}, "Keys"),
          ...actions.map((a) => bindRow(a, again)),
          button("Reset keys", () => {
            stopCapture()
            s.binds = defaultBinds
            changed()
            again()
          }),
        ),
      ),
      button("Back", () => {
        stopCapture()
        onBack()
      }),
    ),
  )
}

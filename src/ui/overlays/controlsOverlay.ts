// Controls overlay (web addition): fixed keys from controls.ts in tabs, opened by "?",
// the HUD "?" button and once at the first game. Game keys are blocked while it is open.

import { i18n } from "../../data/i18n.ts"
import { overlays } from "../../data/overlays.ts"
import { defaultBinds } from "../../input/actions.ts"
import { type ControlTab, controlTabs } from "../../input/controls.ts"
import { isTouchDevice } from "../../input/device.ts"
import { el } from "../core/dom.ts"
import { quietFocus } from "../core/menuAudio.ts"
import { state } from "../core/state.ts"

// touch devices have no keyboard: drop the key column, keep the gamepad one
export const controlRows = (tab: ControlTab): HTMLElement[] => {
  const touch = isTouchDevice()
  return tab.rows.map((r) =>
    el(
      "div",
      { class: "row" },
      el("span", { class: "grow" }, r.label),
      ...(touch ? [] : [el("kbd", {}, r.keys)]),
      ...(r.pad ? [el("kbd", { class: "pad", title: i18n("Gamepad") }, r.pad)] : []),
    ),
  )
}

let close: (() => void) | null = null

export const isControlsOpen = (): boolean => close !== null

export const closeControls = (): void => close?.()

// Tab cycles only through the dialog's buttons: the game UI behind it stays out of reach
function trapTab(e: KeyboardEvent, box: HTMLElement): void {
  const items = [...box.querySelectorAll<HTMLButtonElement>("button")].filter(
    (b) => b.tabIndex >= 0 && !b.disabled,
  )
  if (items.length === 0) return
  e.preventDefault()
  const cur = items.indexOf(document.activeElement as HTMLButtonElement)
  let next = 0
  if (cur < 0) next = e.shiftKey ? items.length - 1 : 0
  else next = (cur + (e.shiftKey ? -1 : 1) + items.length) % items.length
  items[next]?.focus()
}

export function openControls(): void {
  const ui = document.getElementById("ui")
  if (close || !ui) return
  // attachKeyboard releases held keys on blur: no hog keeps walking while key-ups are blocked
  globalThis.dispatchEvent(new Event("blur"))
  const opener = document.activeElement // focus returns here on close (e.g. pause "Controls")
  const panel = el("div", { class: "binds", role: "tabpanel", id: "controls-panel" })
  const shown = controlTabs(state.settings.binds ?? defaultBinds)
  const tabs = shown.map((t, i) =>
    el(
      "button",
      {
        type: "button",
        role: "tab",
        id: `controls-tab-${i}`,
        "aria-controls": "controls-panel",
        onclick: () => select(i),
      },
      t.name,
    ),
  )
  const onTabKey = (e: KeyboardEvent, i: number): void => {
    const n = tabs.length
    const next = { ArrowRight: (i + 1) % n, ArrowLeft: (i + n - 1) % n, Home: 0, End: n - 1 }[e.key]
    if (next === undefined) return
    e.preventDefault()
    select(next)
    tabs[next]?.focus()
  }
  const select = (i: number): void => {
    for (const [j, b] of tabs.entries()) {
      b.setAttribute("aria-selected", String(i === j))
      b.tabIndex = i === j ? 0 : -1
    }
    panel.setAttribute("aria-labelledby", `controls-tab-${i}`)
    const tab = shown[i]
    if (tab) panel.replaceChildren(...controlRows(tab))
  }
  const box = el(
    "section",
    {
      class: "menu controls",
      role: "dialog",
      "aria-modal": "true",
      "aria-label": i18n("Controls"),
    },
    el("h1", {}, i18n("Controls")),
    el("div", { class: "row", role: "tablist" }, ...tabs),
    panel,
    el("button", { type: "button", onclick: closeControls }, i18n("Close")),
  )
  const onKey = (e: KeyboardEvent): void => {
    e.stopImmediatePropagation()
    if (e.type !== "keydown") return
    if (e.key === "Escape" && !e.repeat) closeControls()
    if (e.key === "Tab") trapTab(e, box)
    // the capture blocker swallows the key before the tab's own onkeydown: dispatch it here
    const i = tabs.indexOf(e.target as HTMLButtonElement)
    if (i >= 0) onTabKey(e, i)
  }
  for (const t of ["keydown", "keyup"] as const) globalThis.addEventListener(t, onKey, true)
  overlays.controls = true
  close = () => {
    for (const t of ["keydown", "keyup"] as const) globalThis.removeEventListener(t, onKey, true)
    box.remove()
    close = null
    overlays.controls = false
    if (opener instanceof HTMLElement && opener.isConnected) quietFocus(opener)
  }
  select(0)
  ui.append(box)
  quietFocus(tabs[0])
}

// "?" by KeyboardEvent.key, not code: on German layouts "?" is Shift+Minus (= zoom out)
export function attachControlsKey(): () => void {
  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== "?" || e.repeat) return
    e.stopImmediatePropagation()
    e.preventDefault()
    if (close) close()
    else openControls()
  }
  globalThis.addEventListener("keydown", onKey, true)
  return () => globalThis.removeEventListener("keydown", onKey, true)
}

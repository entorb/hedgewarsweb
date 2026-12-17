// Confirm/alert dialogs (web addition): native confirm()/alert() are invisible in browser
// fullscreen. Appended over the visible screen, so the editor behind stays readable.

import { i18n } from "../../data/i18n.ts"
import { button, el } from "../core/dom.ts"
import { quietFocus } from "../core/menuAudio.ts"

export interface ConfirmOptions {
  title: string
  text?: string
  ok?: string
  cancel?: string
}

interface DialogContent extends ConfirmOptions {
  onOk?: () => void
}

let current: { box: HTMLElement; close: () => void } | null = null

function nextIndex(count: number, cur: number, back: boolean): number {
  if (cur < 0) return back ? count - 1 : 0
  return (cur + (back ? -1 : 1) + count) % count
}

// Tab cycles only through the dialog's buttons: the screen behind it stays out of reach
function trapTab(e: KeyboardEvent, box: HTMLElement): void {
  const items = [...box.querySelectorAll<HTMLButtonElement>("button")].filter((b) => !b.disabled)
  if (items.length === 0) return
  e.preventDefault()
  const cur = items.indexOf(document.activeElement as HTMLButtonElement)
  items[nextIndex(items.length, cur, e.shiftKey)]?.focus()
}

function openDialog(c: DialogContent): void {
  const ui = document.getElementById("ui")
  // show() replaces #ui: a wiped dialog must still drop its key blocker
  if (current && !current.box.isConnected) current.close()
  if (current || !ui) return
  // release held game keys, else a hog keeps walking behind the dialog
  globalThis.dispatchEvent(new Event("blur"))
  const opener = document.activeElement // focus returns here on close
  const ok = button(
    c.ok ?? i18n("OK"),
    () => {
      close()
      c.onOk?.()
    },
    { class: "primary" },
  )
  const cancel = c.cancel === undefined ? null : button(c.cancel, () => close())
  const box = el(
    "section",
    {
      class: "menu dialog",
      role: "dialog",
      "aria-modal": "true",
      "aria-label": c.title,
    },
    el("h1", {}, c.title),
    ...(c.text ? [el("p", {}, c.text)] : []),
    el("div", { class: "row" }, cancel, ok),
  )
  function close(): void {
    for (const t of ["keydown", "keyup"] as const) globalThis.removeEventListener(t, onKey, true)
    box.remove()
    current = null
    if (opener instanceof HTMLElement && opener.isConnected) quietFocus(opener)
  }
  function onKey(e: KeyboardEvent): void {
    e.stopImmediatePropagation()
    if (e.type !== "keydown") return
    if (e.key === "Escape" && !e.repeat) close()
    else if (e.key === "Tab") trapTab(e, box)
  }
  for (const t of ["keydown", "keyup"] as const) globalThis.addEventListener(t, onKey, true)
  current = { box, close }
  ui.append(box)
  quietFocus(ok)
}

export function openConfirm(c: ConfirmOptions, onOk: () => void): void {
  openDialog({ ...c, cancel: c.cancel ?? i18n("Cancel"), onOk })
}

// one OK button: the caller has nothing to run on close
export const openAlert = (text: string): void => openDialog({ title: text })

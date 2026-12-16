// Key rebinding list (pageoptions.cpp / pageeditteam.cpp "Binds"): click a key, press the new one.
import { i18n } from "../../data/i18n.ts"
import { type Action, type Binds, defaultBinds } from "../../input/actions.ts"
import { keysFor, rebind } from "../../input/binds.ts"
import { keyLabel } from "../../input/controls.ts"
import { button, el } from "../core/dom.ts"

const names: Record<string, string> = {
  left: "Walk left",
  right: "Walk right",
  up: "Aim up",
  down: "Aim down",
  precise: "Precise aim / walk",
  jump: "Jump",
  backjump: "Back jump",
  attack: "Fire (hold for power)",
  switch: "Switch hedgehog",
  ammoMenu: "Weapon menu",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  curUp: "Cursor / camera up",
  curDown: "Cursor / camera down",
  curLeft: "Cursor / camera left",
  curRight: "Cursor / camera right",
  put: "Put target",
  zoomReset: "Reset zoom",
  findHog: "Find hedgehog / auto camera",
  hideBars: "Hide team bars (+ Precise + Switch: all)",
  rotateTags: "Hog tags (+ Precise: cycle, + Switch: transparent)",
  mute: "Mute",
  volUp: "Volume up (+ Precise: fine)",
  volDown: "Volume down (+ Precise: fine)",
  gearInfo: "Gear info",
  mission: "Show mission (hold)",
}

const label = (a: Action): string => {
  if (a.startsWith("slot")) return i18n("Weapon slot %1", a.slice(4))
  if (a.startsWith("timer")) return i18n("Timer %1 s", a.slice(5))
  return i18n(names[a] ?? a)
}

// Next key press (capture phase, nothing else sees it) becomes the bind; Escape cancels.
function captureKey(done: (code: string | null) => void): void {
  const onKey = (e: KeyboardEvent): void => {
    e.preventDefault()
    e.stopImmediatePropagation()
    if (e.type === "keyup") return
    globalThis.removeEventListener("keydown", onKey, true)
    globalThis.removeEventListener("keyup", onKey, true)
    done(e.code === "Escape" ? null : e.code)
  }
  globalThis.addEventListener("keydown", onKey, true)
  globalThis.addEventListener("keyup", onKey, true)
}

const actions = [...new Set(Object.values(defaultBinds))]

// `get` returns the current map, `set` stores a new one (undefined = reset to the fallback)
export function bindsEditor(get: () => Binds, set: (b: Binds | undefined) => void): HTMLElement {
  const box = el("div", { class: "binds" })
  const draw = (): void => {
    const binds = get()
    box.replaceChildren(
      ...actions.map((a) => {
        const btn = button(keysFor(binds, a).map(keyLabel).join(" / ") || "–", () => {
          btn.textContent = i18n("Press a key…")
          captureKey((code) => {
            if (code) set(rebind(get(), a, code))
            draw()
          })
        })
        return el("div", { class: "row" }, el("span", { class: "grow" }, label(a)), btn)
      }),
    )
  }
  draw()
  const reset = button(i18n("Reset keys"), () => {
    set(undefined)
    draw()
  })
  return el("div", {}, reset, box)
}

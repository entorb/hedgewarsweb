// Touch overlay (DONE.md Phase 6): on-screen buttons emit the same actions as the keyboard.
// Cursor targeting needs no button: a tap on the world already sends `put x y` (Game.ts).
import type { Action, ActionListener } from "../input/actions.ts"
import { el } from "./dom.ts"

export const isTouchDevice = (): boolean => matchMedia("(pointer: coarse)").matches

type Pad = readonly [action: Action, label: string, text: string, area: string]

// grid areas: move (left), aim + fire (right), tools (top right)
const pads: readonly Pad[] = [
  ["left", "Move left", "◀", "l"],
  ["right", "Move right", "▶", "r"],
  ["jump", "Jump", "Jump", "j"],
  ["backjump", "Back jump", "Back", "b"],
  ["up", "Aim up", "▲", "u"],
  ["down", "Aim down", "▼", "d"],
  ["attack", "Fire (hold for power)", "Fire", "f"],
  ["ammoMenu", "Weapons", "Ammo", "a"],
  ["switch", "Switch hedgehog", "Switch", "s"],
]

// returns detach function; releases held buttons on detach
export function mountTouchControls(root: HTMLElement, emit: ActionListener): () => void {
  const held = new Set<Action>()
  const set = (action: Action, down: boolean): void => {
    if (down === held.has(action)) return
    if (down) held.add(action)
    else held.delete(action)
    emit(action, down)
  }
  const box = el("div", { class: "touch" })
  for (const [action, label, text, area] of pads) {
    const b = el("button", { type: "button", class: `touch-${area}`, "aria-label": label }, text)
    const pointers = new Set<number>() // several fingers on one button: release with the last
    b.addEventListener("pointerdown", (e) => {
      b.setPointerCapture(e.pointerId)
      pointers.add(e.pointerId)
      set(action, true)
    })
    for (const t of ["pointerup", "pointercancel"])
      b.addEventListener(t, (e) => {
        pointers.delete((e as PointerEvent).pointerId)
        if (pointers.size === 0) set(action, false)
      })
    b.addEventListener("contextmenu", (e) => e.preventDefault())
    box.append(b)
  }
  root.append(box)
  return () => {
    for (const a of [...held]) set(a, false)
    box.remove()
  }
}

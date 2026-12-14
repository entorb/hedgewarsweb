// Touch overlay (DONE.md Phase 6): on-screen buttons emit the same actions as the keyboard.
// Cursor targeting needs no button: a tap on the world already sends `put x y` (Game.ts).
import { i18n } from "../data/i18n.ts"
import type { Action, ActionListener } from "../input/actions.ts"
import { helpButton } from "./controlsOverlay.ts"
import { el } from "./dom.ts"

type Pad = readonly [action: Action, label: string, text: string, area: string]

// grid areas: move (left), aim + fire (right), tools (top right), timers (top left)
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
  // shown only for timer weapons (#ui.timerable, set by Game.update)
  ...([1, 2, 3, 4, 5] as const).map(
    (n): Pad => [`timer${n}`, i18n("Timer %1 seconds", n), `${n}s`, `t${n}`],
  ),
]

// returns detach function; releases held buttons on detach
export function mountTouchControls(
  root: HTMLElement,
  emit: ActionListener,
  onPause: () => void,
  onEnergy: () => void,
): () => void {
  const held = new Set<Action>()
  const set = (action: Action, down: boolean): void => {
    if (down === held.has(action)) return
    if (down) held.add(action)
    else held.delete(action)
    emit(action, down)
  }
  const box = el("div", { class: "touch" })
  for (const [action, label, text, area] of pads) {
    const b = el(
      "button",
      { type: "button", class: `touch-${area}`, "aria-label": i18n(label) },
      i18n(text),
    )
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
  box.append(
    helpButton(),
    el(
      "button",
      { type: "button", class: "touch-p", "aria-label": i18n("Pause"), onclick: onPause },
      "II",
    ),
    el(
      "button",
      { type: "button", class: "touch-e", "aria-label": i18n("Team energy"), onclick: onEnergy },
      i18n("Teams"),
    ),
  )
  root.append(box)
  return () => {
    for (const a of [...held]) set(a, false) // NOSONAR
    box.remove()
  }
}

// web addition: desktop HUD buttons for the weapon menu (original: right-click only) and pause
export function mountHudButtons(
  root: HTMLElement,
  emit: ActionListener,
  onPause: () => void,
): () => void {
  const tap = (action: Action) => (): void => {
    emit(action, true)
    emit(action, false)
  }
  const box = el(
    "div",
    { class: "touch" },
    el(
      "button",
      { type: "button", class: "touch-a hud-weapons", onclick: tap("ammoMenu") },
      i18n("Weapons"),
      el("small", {}, i18n("E / Right Shift / right-click")),
    ),
    helpButton(),
    el(
      "button",
      { type: "button", class: "touch-p", "aria-label": i18n("Pause"), onclick: onPause },
      "II",
    ),
  )
  root.append(box)
  return () => box.remove()
}

// Touch overlay (DONE.md Phase 6): on-screen buttons emit the same actions as the keyboard.
// Cursor targeting needs no button: a tap on the world already sends `put x y` (Game.ts).
import { i18n } from "../data/i18n.ts"
import type { Action, ActionListener } from "../input/actions.ts"
import { isDoubleTap } from "../input/doubleTap.ts"
import { el } from "./dom.ts"

type Pad = readonly [action: Action, label: string, text: string, area: string]

// web addition: playful line icons (currentColor, so the pressed state inverts them); the
// aria-label keeps the name for screen readers
const svg = (body: string): string =>
  `<svg viewBox="0 0 32 32" width="34" height="34" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
const icons: Partial<Record<Action, string>> = {
  // hop arc with motion dots and a landing arrow
  jump: svg(
    '<path d="M5 25 Q13 3 25 17"/><path d="M20 17h5.5v-5.5"/><circle cx="5" cy="25" r="1.6" fill="currentColor"/><circle cx="9" cy="28" r="1.2" fill="currentColor" stroke="none"/>',
  ),
  // explosion burst
  attack: svg(
    '<path d="M16 3l2.6 7.2 6.9-3.4-3.4 6.9L29 16l-7.2 2.6 3.4 6.9-6.9-3.4L16 29l-2.6-7.2-6.9 3.4 3.4-6.9L3 16l7.2-2.6-3.4-6.9 6.9 3.4z"/><circle cx="16" cy="16" r="3.2" fill="currentColor"/>',
  ),
  // cartoon bomb with a sparking fuse
  ammoMenu: svg(
    '<circle cx="13.5" cy="19" r="9"/><path d="M19.5 12.5l2.5-2.5"/><path d="M22 10 Q24 5 28 6"/><path d="M28 2.5v2M31 6h-2M30.5 3.5l-1.4 1.4"/><path d="M9.5 16.5a4 4 0 0 1 3.5-3"/>',
  ),
}

// grid areas: move (left), weapons + fire + aim (right), tools (top right), timers (top left)
const pads: readonly Pad[] = [
  ["left", "Move left", "◀", "l"],
  ["right", "Move right", "▶", "r"],
  ["jump", "Jump", "Jump", "j"],
  ["up", "Aim up", "▲", "u"],
  ["down", "Aim down", "▼", "d"],
  ["attack", "Fire (hold for power)", "Fire", "f"],
  ["ammoMenu", "Weapons", "Ammo", "a"],
  ["switch", "Switch hedgehog", "Switch", "s"],
  // timers only for timer weapons (#ui.timerable), switch only while switching is possible
  // (#ui.switchable); both set by Game.update
  ...([1, 2, 3, 4, 5] as const).map(
    (n): Pad => [`timer${n}`, i18n("Timer %1 seconds", n), `${n}s`, `t${n}`],
  ),
]

const groupOf: Partial<Record<string, "move" | "aim" | "tools">> = {
  j: "move",
  l: "move",
  r: "move",
  u: "aim",
  d: "aim",
  f: "aim",
  s: "tools",
  a: "aim",
}

// pointer-capture hold button: onDown at the first finger, onUp when the last one leaves
function bindHold(b: HTMLElement, onDown: (e: PointerEvent) => void, onUp: () => void): void {
  const pointers = new Set<number>() // several fingers on one button: release with the last
  b.addEventListener("pointerdown", (e) => {
    b.setPointerCapture(e.pointerId)
    pointers.add(e.pointerId)
    onDown(e)
  })
  for (const t of ["pointerup", "pointercancel"])
    b.addEventListener(t, (e) => {
      pointers.delete((e as PointerEvent).pointerId)
      if (pointers.size === 0) onUp()
    })
  b.addEventListener("contextmenu", (e) => e.preventDefault())
}

// attack buttons show the selected weapon (Game.update sets --weapon-icon, class weapon-icon on #ui)
const fireIcon = (): string => `${icons.attack}<span class="fire-weapon"></span>`

// returns detach function; releases held buttons on detach
export function mountTouchControls(
  root: HTMLElement,
  emit: ActionListener,
  onPause: () => void,
  onEnergy: () => void,
): () => void {
  const held = new Set<Action>()
  const jumpTap = { last: Number.NEGATIVE_INFINITY }
  const set = (action: Action, down: boolean): void => {
    if (down === held.has(action)) return
    if (down) held.add(action)
    else held.delete(action)
    emit(action, down)
  }
  const box = el("div", { class: "touch" })
  // corner grids: labels set the button widths (German "Springen", "Wechsel"), the grid keeps
  // them apart; timers stay absolute in the box
  const groups = {
    move: el("div", { class: "pad-move" }),
    aim: el("div", { class: "pad-aim" }),
    tools: el("div", { class: "pad-tools" }),
  }
  box.append(groups.move, groups.aim, groups.tools)
  for (const [action, label, text, area] of pads) {
    const b = el(
      "button",
      { type: "button", class: `touch-${area}`, "aria-label": i18n(label) },
      icons[action] ? "" : i18n(text),
    )
    const icon = action === "attack" ? fireIcon() : icons[action]
    if (icon) b.innerHTML = icon // constant markup from this file
    bindHold(
      b,
      (e) => {
        // web addition: double-tap Jump = high jump (the original needs its own key)
        if (action === "jump" && isDoubleTap(jumpTap.last, e.timeStamp)) {
          jumpTap.last = Number.NEGATIVE_INFINITY
          emit("backjump", true)
          emit("backjump", false)
          return
        }
        if (action === "jump") jumpTap.last = e.timeStamp
        set(action, true)
      },
      () => set(action, false),
    )
    ;(groupOf[area] ? groups[groupOf[area]] : box).append(b)
  }
  box.append(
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
  const fire = el("button", {
    type: "button",
    class: "touch-f hud-fire",
    "aria-label": i18n("Fire (hold for power)"),
  })
  fire.innerHTML = fireIcon() // constant markup from this file
  bindHold(
    fire,
    () => emit("attack", true),
    () => emit("attack", false),
  )
  const box = el(
    "div",
    { class: "touch" },
    fire,
    el(
      "button",
      { type: "button", class: "touch-a hud-weapons", onclick: tap("ammoMenu") },
      i18n("Weapons"),
      el("small", {}, i18n("E / Right Shift / right-click")),
    ),
    el(
      "button",
      { type: "button", class: "touch-p", "aria-label": i18n("Pause"), onclick: onPause },
      "II",
    ),
  )
  root.append(box)
  return () => {
    emit("attack", false)
    box.remove()
  }
}

// Gamepad navigation for DOM menus (web addition): d-pad/stick moves focus, A clicks, B = Back.
// Runs only while a `.menu` is in #ui; in game the pad goes through Game.update (gamepad.ts).
import { i18n } from "../data/i18n.ts"
import { firstPad, heldInputs, type PadInput, padEdges } from "../input/gamepad.ts"

export type Dir = "left" | "right" | "up" | "down"
interface Box {
  x: number
  y: number
}

const VECTORS: Record<Dir, Box> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
}

// index of the nearest center in direction `dir` from `from`, -1 if none
export function pickNext(centers: readonly Box[], from: number, dir: Dir): number {
  const cur = centers[from]
  if (!cur) return centers.length > 0 ? 0 : -1
  const v = VECTORS[dir]
  let best = -1
  let bestScore = Number.POSITIVE_INFINITY
  for (const [i, c] of centers.entries()) {
    const along = (c.x - cur.x) * v.x + (c.y - cur.y) * v.y
    const across = Math.abs((c.x - cur.x) * v.y) + Math.abs((c.y - cur.y) * v.x)
    const score = along + 2 * across
    if (i !== from && along > 1 && score < bestScore) {
      best = i
      bestScore = score
    }
  }
  return best
}

const BACK = new Set(
  ["Back", "Close", "Resume", "Cancel", "Back to menu"].map((label) => i18n(label)),
)
const FOCUSABLE = "button:not(:disabled), select:not(:disabled), input:not(:disabled)"

const menuRoot = (): HTMLElement | undefined =>
  [...document.querySelectorAll<HTMLElement>("#ui .menu")].at(-1)

const focusables = (root: HTMLElement): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((e) => e.offsetParent !== null)

// range/select: left/right change the value instead of moving focus
function adjust(target: Element | null, dir: Dir): boolean {
  if (dir !== "left" && dir !== "right") return false
  const step = dir === "right" ? 1 : -1
  if (target instanceof HTMLInputElement && target.type === "range") {
    target.stepUp(step)
  } else if (target instanceof HTMLSelectElement) {
    target.selectedIndex = Math.max(
      0,
      Math.min(target.options.length - 1, target.selectedIndex + step),
    )
  } else {
    return false
  }
  target.dispatchEvent(new Event("input", { bubbles: true }))
  target.dispatchEvent(new Event("change", { bubbles: true }))
  return true
}

function move(root: HTMLElement, dir: Dir): void {
  const active = document.activeElement
  if (adjust(active, dir)) return
  const list = focusables(root)
  const centers = list.map((e) => {
    const r = e.getBoundingClientRect()
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
  })
  const from = active instanceof HTMLElement ? list.indexOf(active) : -1
  list[pickNext(centers, from, dir)]?.focus()
}

function press(root: HTMLElement, input: PadInput): void {
  if (input === "up" || input === "down" || input === "left" || input === "right") {
    move(root, input)
  } else if (input === "jump") {
    const active = document.activeElement
    if (active instanceof HTMLElement && root.contains(active)) active.click()
  } else if (input === "backjump") {
    focusables(root)
      .find((b) => BACK.has(b.getAttribute("aria-label") ?? b.textContent ?? ""))
      ?.click()
  }
}

export function attachPadNav(): () => void {
  let prev: Set<PadInput> = new Set()
  let raf = 0
  const frame = (): void => {
    const pad = firstPad()
    const next = pad ? heldInputs(pad) : new Set<PadInput>()
    const root = menuRoot()
    if (root) {
      for (const { input, down } of padEdges(prev, next)) if (down) press(root, input)
    }
    prev = next
    raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)
  return () => cancelAnimationFrame(raf)
}

// Gamepad navigation for DOM menus (web addition): d-pad/stick moves focus, A/X click (or open a
// select as a list: up/down pick, A/X keep, B cancel), B = Back.
// Runs only while a `.menu` is in #ui; in game the pad goes through Game.update (gamepad.ts).
import { i18n } from "../../data/i18n.ts"
import { type PadInput, padEdges, padsHeld } from "../../input/gamepad.ts"

export type Dir = "left" | "right" | "up" | "down"
interface Box {
  x: number
  y: number
  /** half width/height: sideways overlap counts as no offset */
  hw?: number
  hh?: number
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
    const dx = Math.abs(c.x - cur.x)
    const dy = Math.abs(c.y - cur.y)
    const gap = v.x === 0 ? dx - (c.hw ?? 0) - (cur.hw ?? 0) : dy - (c.hh ?? 0) - (cur.hh ?? 0)
    // center offset only breaks ties: a wider button in a column is not skipped
    const score = along + 2 * Math.max(0, gap) + 0.25 * (v.x === 0 ? dx : dy)
    if (i !== from && along > 1 && score < bestScore) {
      best = i
      bestScore = score
    }
  }
  return best
}

const BACK = new Set(
  ["Back", "Close", "Resume", "Cancel", "Back to menu", "Back to room", "OK"].map((label) =>
    i18n(label),
  ),
)
const FOCUSABLE = "button:not(:disabled), select:not(:disabled), input:not(:disabled)"

const menuRoot = (): HTMLElement | undefined =>
  [...document.querySelectorAll<HTMLElement>("#ui .menu")].at(-1)

const focusables = (root: HTMLElement): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((e) => e.offsetParent !== null)

export const clampStep = (i: number, step: number, n: number): number =>
  Math.max(0, Math.min(n - 1, i + step))

// range: left/right change the value instead of moving focus (selects open with A/X instead)
function adjust(target: Element | null, dir: Dir): boolean {
  if (dir !== "left" && dir !== "right") return false
  if (!(target instanceof HTMLInputElement && target.type === "range")) return false
  target.stepUp(dir === "right" ? 1 : -1)
  target.dispatchEvent(new Event("input", { bubbles: true }))
  target.dispatchEvent(new Event("change", { bubbles: true }))
  return true
}

// center in the menu's scroll coordinates; the sticky action bar counts at its unstuck place (end
// of the menu), else it covers content and catches up/down, and covered items are never reached
function centerIn(root: HTMLElement, top: number, e: HTMLElement): Box {
  const r = e.getBoundingClientRect()
  const bar = e.closest<HTMLElement>(".actions")
  const y =
    bar && root.contains(bar)
      ? root.scrollHeight - bar.offsetHeight + r.y - bar.getBoundingClientRect().y
      : r.y - top
  return { x: r.x + r.width / 2, y: y + r.height / 2, hw: r.width / 2, hh: r.height / 2 }
}

// nearest scroll box inside the menu (map list, hat grid), the menu itself if none
function scrollBox(root: HTMLElement, e: HTMLElement, memo: Map<Element, boolean>): Element {
  for (let p = e.parentElement; p && p !== root; p = p.parentElement) {
    let scrolls = memo.get(p)
    if (scrolls === undefined) {
      scrolls =
        p.scrollHeight > p.clientHeight && /auto|scroll/u.test(getComputedStyle(p).overflowY)
      memo.set(p, scrolls)
    }
    if (scrolls) return p
  }
  return root
}

const overlaps = (a: DOMRect, b: DOMRect): boolean =>
  a.bottom > b.top && a.top < b.bottom && a.right > b.left && a.left < b.right

// items clipped by another scroll box overlap visible ones: only reachable from inside their box
function reachable(root: HTMLElement, active: Element | null): HTMLElement[] {
  const memo = new Map<Element, boolean>()
  const own = active instanceof HTMLElement ? scrollBox(root, active, memo) : root
  return focusables(root).filter((e) => {
    const box = scrollBox(root, e, memo)
    return (
      box === root ||
      box === own ||
      overlaps(e.getBoundingClientRect(), box.getBoundingClientRect())
    )
  })
}

function move(root: HTMLElement, dir: Dir): void {
  const active = document.activeElement
  if (adjust(active, dir)) return
  const list = reachable(root, active)
  const top = root.getBoundingClientRect().y - root.scrollTop
  const centers = list.map((e) => centerIn(root, top, e))
  const from = active instanceof HTMLElement ? list.indexOf(active) : -1
  list[pickNext(centers, from, dir)]?.focus()
}

// left stick and d-pad both move focus
const DIRS: Partial<Record<PadInput, Dir>> = {
  up: "up",
  down: "down",
  left: "left",
  right: "right",
  dUp: "up",
  dDown: "down",
  dLeft: "left",
  dRight: "right",
}
const REPEAT_DELAY_MS = 400
const REPEAT_MS = 120

export interface Repeat {
  input: PadInput
  at: number // next repeat time
}

// hold-to-repeat for a held direction; advances `rep.at` when it fires
export function repeatDue(rep: Repeat | null, held: ReadonlySet<PadInput>, now: number): boolean {
  if (!(rep && held.has(rep.input)) || now < rep.at) return false
  rep.at = now + REPEAT_MS
  return true
}

// the native select popup ignores the pad: an opened select shows its options as a list (size)
let openSel: { sel: HTMLSelectElement; old: number } | null = null
const MAX_LIST_ROWS = 8

function openSelect(sel: HTMLSelectElement): void {
  openSel = { sel, old: sel.selectedIndex }
  sel.size = Math.min(MAX_LIST_ROWS, Math.max(2, sel.options.length))
  sel.classList.add("pad-open")
}

function closeSelect(keep: boolean): void {
  if (!openSel) return
  const { sel, old } = openSel
  openSel = null
  sel.removeAttribute("size")
  sel.classList.remove("pad-open")
  if (!keep) {
    sel.selectedIndex = old
  } else if (sel.selectedIndex !== old) {
    sel.dispatchEvent(new Event("change", { bubbles: true }))
  }
}

// true when an open select took the input
function selectPress(input: PadInput): boolean {
  if (!openSel) return false
  const { sel } = openSel
  if (!sel.isConnected || document.activeElement !== sel) {
    closeSelect(false)
    return false
  }
  const dir = DIRS[input]
  if (dir === "up" || dir === "down") {
    sel.selectedIndex = clampStep(sel.selectedIndex, dir === "down" ? 1 : -1, sel.options.length)
  } else if (input === "jump" || input === "attack") {
    closeSelect(true)
  } else if (input === "back") {
    closeSelect(false)
  }
  return true
}

function activate(root: HTMLElement): void {
  const active = document.activeElement
  if (!(active instanceof HTMLElement && root.contains(active))) return
  if (active instanceof HTMLSelectElement) {
    openSelect(active)
  } else {
    active.click()
  }
}

function press(root: HTMLElement, input: PadInput): void {
  if (selectPress(input)) return
  const dir = DIRS[input]
  if (dir) {
    move(root, dir)
  } else if (input === "jump" || input === "attack") {
    activate(root)
  } else if (input === "back") {
    focusables(root)
      .find((b) => BACK.has(b.getAttribute("aria-label") ?? b.textContent ?? ""))
      ?.click()
  }
}

// presses for the down edges; returns the new repeat when a direction went down
function pressEdges(
  root: HTMLElement,
  edges: { input: PadInput; down: boolean }[],
  now: number,
): Repeat | undefined {
  let rep: Repeat | undefined
  for (const { input, down } of edges) {
    if (down) {
      press(root, input)
      if (DIRS[input]) rep = { input, at: now + REPEAT_DELAY_MS }
    }
  }
  return rep
}

// Script focus after canvas/pointer use does not match :focus-visible (and Safari differs): any pad
// input sets `pad-nav` on <html>, CSS styles `.pad-nav :focus`; a pointer press clears it.
const PAD_CLASS = "pad-nav"

export function attachPadNav(): () => void {
  const clear = (): void => document.documentElement.classList.remove(PAD_CLASS)
  document.addEventListener("pointerdown", clear, true)
  let prev: Set<PadInput> = new Set()
  let rep: Repeat | null = null
  let raf = 0
  const frame = (now: number): void => {
    const next = padsHeld()
    if (next.size > 0) document.documentElement.classList.add(PAD_CLASS)
    const root = menuRoot()
    if (root) {
      rep = pressEdges(root, padEdges(prev, next), now) ?? rep
      if (rep && repeatDue(rep, next, now)) press(root, rep.input)
    }
    prev = next
    raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)
  return () => {
    cancelAnimationFrame(raf)
    document.removeEventListener("pointerdown", clear, true)
  }
}

// Mouse position for screen-edge scrolling, from window events: Phaser loses the mouse as soon as
// it overshoots a windowed browser, and never sees it over the HUD buttons.
export const EXIT_SCROLL_MS = 1500 // keep scrolling this long after the mouse left the window

interface Size {
  width: number
  height: number
}
interface Pos {
  x: number
  y: number
}

// the mouse left through the nearest edge: put it onto that edge
function snapToEdge({ x, y }: Pos, { width, height }: Size): Pos {
  const dx = Math.min(x, width - x)
  const dy = Math.min(y, height - y)
  if (dx < dy) return { x: x < width / 2 ? 0 : width, y }
  return { x, y: y < height / 2 ? 0 : height }
}

export function createEdgeMouse(
  target: EventTarget,
  size: () => Size,
  now: () => number = () => performance.now(),
) {
  let pos: Pos | null = null
  let leftAt: number | null = null
  const move = (e: Event): void => {
    const p = e as PointerEvent
    if (p.pointerType !== "mouse") return
    leftAt = null
    // a held button drags the view, a button is there to be clicked
    const busy = p.buttons !== 0 || (p.target as Partial<Element> | null)?.closest?.("button")
    pos = busy ? null : { x: p.clientX, y: p.clientY }
  }
  const out = (e: Event): void => {
    const p = e as PointerEvent
    if (p.pointerType !== "mouse" || p.relatedTarget !== null || p.buttons !== 0) return
    pos = snapToEdge({ x: p.clientX, y: p.clientY }, size())
    leftAt = now()
  }
  const blur = (): void => {
    pos = null
  }
  target.addEventListener("pointermove", move)
  target.addEventListener("pointerout", out)
  target.addEventListener("blur", blur)
  return {
    pos: (): Pos | null => (leftAt !== null && now() - leftAt > EXIT_SCROLL_MS ? null : pos),
    detach: (): void => {
      target.removeEventListener("pointermove", move)
      target.removeEventListener("pointerout", out)
      target.removeEventListener("blur", blur)
    },
  }
}

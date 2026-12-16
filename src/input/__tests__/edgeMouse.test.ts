import { expect, it } from "vitest"
import { createEdgeMouse, EXIT_SCROLL_MS } from "../edgeMouse.ts"

const setup = () => {
  const target = new EventTarget()
  const clock = { t: 0 }
  const mouse = createEdgeMouse(
    target,
    () => ({ width: 800, height: 600 }),
    () => clock.t,
  )
  const send = (type: string, init: object = {}) =>
    target.dispatchEvent(
      Object.assign(new Event(type), {
        pointerType: "mouse",
        buttons: 0,
        relatedTarget: null,
        ...init,
      }),
    )
  return { clock, mouse, send }
}

it("keeps scrolling on the exit edge for a while, then stops", () => {
  const { clock, mouse, send } = setup()
  expect(mouse.pos()).toBeNull()
  send("pointermove", { clientX: 400, clientY: 300 })
  expect(mouse.pos()).toEqual({ x: 400, y: 300 })
  send("pointerout", { clientX: 750, clientY: 300 })
  expect(mouse.pos()).toEqual({ x: 800, y: 300 })
  clock.t = EXIT_SCROLL_MS + 1
  expect(mouse.pos()).toBeNull()
})

it("ignores drags, touch and an unfocused window", () => {
  const { mouse, send } = setup()
  send("pointermove", { clientX: 1, clientY: 1, buttons: 1 })
  send("pointermove", { clientX: 1, clientY: 1, pointerType: "touch" })
  expect(mouse.pos()).toBeNull()
  send("pointermove", { clientX: 1, clientY: 1 })
  send("blur")
  expect(mouse.pos()).toBeNull()
})

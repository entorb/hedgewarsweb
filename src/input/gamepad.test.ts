import { describe, expect, it } from "vitest"
import { heldInputs, nextSlot, padEdges } from "./gamepad.ts"

describe("gamepad", () => {
  it("maps buttons, d-pad and stick deadzone", () => {
    const buttons = Array.from({ length: 16 }, () => false)
    buttons[0] = true
    buttons[15] = true
    const held = heldInputs({ buttons, axes: [-0.9, 0.2] })
    expect([...held].sort((a, b) => a.localeCompare(b))).toEqual(["jump", "left", "right"])
    expect(heldInputs({ buttons: [], axes: [0.4, -0.4] }).size).toBe(0)
  })
  it("reports down and up edges only", () => {
    const edges = padEdges(new Set(["left", "jump"]), new Set(["left", "attack"]))
    expect(edges).toEqual([
      { input: "attack", down: true },
      { input: "jump", down: false },
    ])
  })

  it("cycles slots from the current one", () => {
    expect([
      nextSlot(3, 1),
      nextSlot(10, 1),
      nextSlot(1, -1),
      nextSlot(0, 1),
      nextSlot(0, -1),
    ]).toEqual([4, 1, 10, 1, 10])
  })
})

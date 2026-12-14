import { afterEach, describe, expect, it, vi } from "vitest"
import { createGamepad, heldInputs, nextSlot, padEdges } from "./gamepad.ts"

// fake pad with the given standard-mapping buttons held
const fakePad = (...held: number[]) => ({
  connected: true,
  axes: [0, 0, 0, 0],
  buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: held.includes(i) })),
})

function setup(pads: (ReturnType<typeof fakePad> | null)[]) {
  vi.stubGlobal("navigator", { getGamepads: () => pads })
  const log: string[] = []
  const poll = createGamepad({
    emit: (a, down) => log.push(`${a}${down ? "+" : "-"}`),
    pause: () => log.push("pause"),
    back: () => false,
    curSlot: () => 0,
    timer: () => log.push("timer"),
  })
  return { log, poll }
}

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

  describe("several pads act as one", () => {
    afterEach(() => {
      vi.unstubAllGlobals()
    })
    it("keeps an input down while any pad holds it", () => {
      const pads = [fakePad(14), null, fakePad(14)]
      const { log, poll } = setup(pads)
      poll()
      pads[0] = fakePad()
      poll()
      expect(log).toEqual(["left+"])
      pads[2] = fakePad()
      poll()
      expect(log).toEqual(["left+", "left-"])
    })
    it("muted: sends releases only", () => {
      const pads = [fakePad(6)]
      const { log, poll } = setup(pads)
      poll()
      pads[0] = fakePad(0, 9)
      poll(true)
      poll(true)
      expect(log).toEqual(["precise+", "precise-"])
    })
    it("maps Select, L3 and R3", () => {
      const pads = [fakePad(8, 10, 11)]
      const { log, poll } = setup(pads)
      poll()
      expect(log.sort((a, b) => a.localeCompare(b))).toEqual(["findHog+", "switch+", "timer"])
    })
    it("LT + RB / LB / L3 zoom instead of slot and find hog", () => {
      const pads = [fakePad(6)]
      const { log, poll } = setup(pads)
      poll()
      for (const b of [5, 4, 10]) {
        pads[0] = fakePad(6, b)
        poll()
        pads[0] = fakePad(6)
        poll()
      }
      expect(log.filter((e) => e.endsWith("+"))).toEqual([
        "precise+",
        "zoomIn+",
        "zoomOut+",
        "zoomReset+",
      ])
    })
  })
})

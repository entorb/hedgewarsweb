import { afterEach, describe, expect, it, vi } from "vitest"
import { createGamepad, heldInputs, padEdges, stickVector } from "../gamepad.ts"

// fake pad with the given standard-mapping buttons held
const fakePad = (...held: number[]) => ({
  connected: true,
  axes: [0, 0, 0, 0],
  buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: held.includes(i) })),
})

interface Flags {
  menu?: boolean
  target?: boolean
}

function setup(pads: (ReturnType<typeof fakePad> | null)[], flags: Flags = {}) {
  vi.stubGlobal("navigator", { getGamepads: () => pads })
  const log: string[] = []
  const poll = createGamepad({
    emit: (a, down) => log.push(`${a}${down ? "+" : "-"}`),
    pause: () => log.push("pause"),
    back: () => {
      if (flags.menu) log.push("close")
      return flags.menu === true
    },
    menuOpen: () => flags.menu === true,
    choosingTarget: () => flags.target === true,
    weapon: (step) => log.push(`weapon${step}`),
    timer: (step) => log.push(`timer${step}`),
  })
  return { log, poll }
}

// press and release one button per entry
function tap(pads: (ReturnType<typeof fakePad> | null)[], buttons: number[]) {
  const { log, poll } = setup(pads)
  for (const b of buttons) {
    pads[0] = fakePad(b)
    poll(false)
    pads[0] = fakePad()
    poll(false)
  }
  return log.filter((e) => !e.endsWith("-"))
}

describe("gamepad", () => {
  it("maps buttons, d-pad and stick deadzone", () => {
    const buttons = Array.from({ length: 16 }, () => false)
    buttons[0] = true
    buttons[15] = true
    const held = heldInputs({ buttons, axes: [-0.9, 0.2] })
    expect([...held].sort((a, b) => a.localeCompare(b))).toEqual(["dRight", "jump", "left"])
    expect(heldInputs({ buttons: [], axes: [0.4, -0.4] }).size).toBe(0)
  })
  it("scales the right stick past the deadzone", () => {
    expect(stickVector({ buttons: [], axes: [0, 0, 0.1, -0.05] })).toEqual({ x: 0, y: 0 })
    expect(stickVector({ buttons: [], axes: [0, 0, 1, 0] })).toEqual({ x: 1, y: 0 })
    expect(stickVector({ buttons: [], axes: [0, 0, 0, -0.575] }).y).toBeCloseTo(-0.5)
  })
  it("reports down and up edges only", () => {
    const edges = padEdges(new Set(["left", "jump"]), new Set(["left", "attack"]))
    expect(edges).toEqual([
      { input: "attack", down: true },
      { input: "jump", down: false },
    ])
  })

  describe("several pads act as one", () => {
    afterEach(() => {
      vi.unstubAllGlobals()
    })
    it("keeps an input down while any pad holds it", () => {
      const pads = [fakePad(2), null, fakePad(2)]
      const { log, poll } = setup(pads)
      poll()
      pads[0] = fakePad()
      poll()
      expect(log).toEqual(["attack+"])
      pads[2] = fakePad()
      poll()
      expect(log).toEqual(["attack+", "attack-"])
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
    it("maps X, Y, LT, RT, Back, Start, R3; L3 unused", () => {
      expect(tap([null], [2, 3, 6, 7, 8, 9, 11, 10])).toEqual([
        "attack+",
        "ammoMenu+",
        "precise+",
        "backjump+",
        "switch+",
        "pause",
        "findHog+",
      ])
    })
    it("A: every press jumps (no double-tap high jump)", () => {
      expect(tap([null], [0, 0, 0])).toEqual(["jump+", "jump+", "jump+"])
    })
    it("A puts the target while choosing one", () => {
      const pads = [fakePad(0)]
      const { log, poll } = setup(pads, { target: true })
      poll()
      pads[0] = fakePad()
      poll()
      expect(log).toEqual(["put+", "put-"])
    })
    it("B: cycles the timer, closes the weapon menu when open", () => {
      expect(tap([null], [1])).toEqual(["timer0"])
      const pads = [fakePad(1)]
      const { log, poll } = setup(pads, { menu: true })
      poll()
      expect(log).toEqual(["close"])
    })
    it("LB / RB: previous / next weapon", () => {
      expect(tap([null], [4, 5])).toEqual(["weapon-1", "weapon1"])
    })
    it("d-pad: timer down / up, zoom in / out", () => {
      expect(tap([null], [14, 15, 12, 13])).toEqual(["timer-1", "timer1", "zoomIn+", "zoomOut+"])
    })
    it("d-pad navigates the open weapon menu", () => {
      const pads = [fakePad(14)]
      const { log, poll } = setup(pads, { menu: true })
      poll()
      pads[0] = fakePad()
      poll()
      expect(log).toEqual(["left+", "left-"])
    })
    it("stick and d-pad on the same direction release it once both are up", () => {
      const pads = [{ ...fakePad(), axes: [-1, 0, 0, 0] }]
      const { log, poll } = setup(pads, { menu: true })
      poll()
      pads[0] = { ...fakePad(14), axes: [-1, 0, 0, 0] }
      poll()
      pads[0] = fakePad(14)
      poll()
      expect(log).toEqual(["left+"])
      pads[0] = fakePad()
      poll()
      expect(log).toEqual(["left+", "left-"])
    })
  })
})

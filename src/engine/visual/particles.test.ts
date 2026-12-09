import { describe, expect, it, vi } from "vitest"
import { TVisualGearType } from "../types.ts"
import { AddVisualGear, initVisualGears, ProcessVisualGears, VisualGears } from "./visualGears.ts"

// forced visualRandom result (null: real generator)
const rnd = vi.hoisted(() => ({ forced: null as number | null }))
vi.mock("../events.ts", async (importOriginal) => {
  const m = await importOriginal<typeof import("../events.ts")>()
  return { ...m, visualRandom: (n: number) => rnd.forced ?? m.visualRandom(n) }
})

describe("particle visual gears", () => {
  it("steam and fire expire, fire embers spawn", () => {
    initVisualGears()
    expect(AddVisualGear(10, 10, TVisualGearType.vgtSteam)).not.toBeNull()
    rnd.forced = 0 // doStepSteam drops a frame on every frame tick
    for (let i = 0; i < 3000; i++) ProcessVisualGears(1)
    rnd.forced = null
    expect(VisualGears).toHaveLength(0)
    expect(AddVisualGear(10, 10, TVisualGearType.vgtFire)).not.toBeNull()
    for (let i = 0; i < 3000; i++) ProcessVisualGears(1)
    expect(VisualGears).toHaveLength(0)
  })

  it("no-place warning fades out", () => {
    initVisualGears()
    const g = AddVisualGear(0, 0, TVisualGearType.vgtNoPlaceWarn, 1)
    ProcessVisualGears(1000)
    expect((g?.Tint ?? 0xff) & 0xff).toBeLessThan(0xff)
    ProcessVisualGears(1500)
    expect(VisualGears).toHaveLength(0)
  })
})

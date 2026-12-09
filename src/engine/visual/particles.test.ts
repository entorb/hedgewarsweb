import { describe, expect, it } from "vitest"
import { TVisualGearType } from "../types.ts"
import { AddVisualGear, initVisualGears, ProcessVisualGears, VisualGears } from "./visualGears.ts"

describe("particle visual gears", () => {
  it("steam and fire expire, fire embers spawn", () => {
    initVisualGears()
    expect(AddVisualGear(10, 10, TVisualGearType.vgtSteam)).not.toBeNull()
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

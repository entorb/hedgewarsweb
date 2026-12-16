import { describe, expect, it } from "vitest"
import { healthLines } from "../stats.ts"

const sample = (a: number, b: number) => [
  { team: "A", color: 0xff_00_00, health: a },
  { team: "B", color: 0x00_00_ff, health: b },
]

describe("healthLines", () => {
  it("needs two samples", () => {
    expect(healthLines([])).toBeNull()
    expect(healthLines([sample(100, 100)])).toBeNull()
  })

  it("draws one line per team, health scaled to the maximum", () => {
    const lines = healthLines([sample(100, 100), sample(100, 50), sample(0, 0)])
    expect(lines?.map((l) => l.team)).toEqual(["A", "B"])
    expect(lines?.[0]?.points).toBe("0.0,0.0 200.0,0.0 400.0,160.0")
    expect(lines?.[1]?.points).toBe("0.0,0.0 200.0,80.0 400.0,160.0")
  })
})

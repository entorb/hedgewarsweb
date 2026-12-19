import { describe, expect, it } from "vitest"
import { clampStep, pickNext, type Repeat, repeatDue } from "../padNav.ts"

describe("padNav", () => {
  const grid = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 0, y: 40 },
    { x: 100, y: 40 },
  ]
  it("moves to the nearest control in the direction", () => {
    expect([
      pickNext(grid, 0, "right"),
      pickNext(grid, 0, "down"),
      pickNext(grid, 3, "up"),
    ]).toEqual([1, 2, 1])
  })
  it("keeps a wider control in a column (sideways overlap)", () => {
    const column = [
      { x: 0, y: 0, hw: 30, hh: 10 },
      { x: 28, y: 44, hw: 58, hh: 10 },
      { x: 1, y: 88, hw: 31, hh: 10 },
    ]
    expect([pickNext(column, 0, "down"), pickNext(column, 2, "up")]).toEqual([1, 1])
  })
  it("stays put at the edge, starts at the first control", () => {
    expect(pickNext(grid, 0, "left")).toBe(-1)
    expect(pickNext(grid, -1, "down")).toBe(0)
  })
  it("repeats a held direction after the delay", () => {
    const rep: Repeat = { input: "down", at: 400 }
    const held = new Set(["down"] as const)
    expect([
      repeatDue(rep, held, 399),
      repeatDue(rep, held, 400),
      repeatDue(rep, held, 500),
      repeatDue(rep, held, 520),
      repeatDue(rep, new Set(), 900),
      repeatDue(null, held, 900),
    ]).toEqual([false, true, false, true, false, false])
  })
  it("steps an open select within its options", () => {
    expect([clampStep(0, -1, 3), clampStep(1, 1, 3), clampStep(2, 1, 3)]).toEqual([0, 2, 2])
  })
})

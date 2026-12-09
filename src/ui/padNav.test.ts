import { describe, expect, it } from "vitest"
import { pickNext } from "./padNav.ts"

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
  it("stays put at the edge, starts at the first control", () => {
    expect(pickNext(grid, 0, "left")).toBe(-1)
    expect(pickNext(grid, -1, "down")).toBe(0)
  })
})

import { describe, expect, it } from "vitest"
import { cursorDelta, edgeDir, keyVector } from "../cursor.ts"

describe("cursor", () => {
  it("moves 10 px per frame, 3 when precise, cancels opposite keys", () => {
    const f = 1000 / 60
    expect(cursorDelta(keyVector(new Set(["curRight"])), false, f)).toEqual({ x: 10, y: 0 })
    expect(cursorDelta(keyVector(new Set(["curUp"])), true, f)).toEqual({ x: 0, y: -3 })
    expect(cursorDelta(keyVector(new Set(["curLeft", "curRight"])), false, 16)).toEqual({
      x: 0,
      y: 0,
    })
  })

  it("scales the stick: max 6 px per frame, x0.3 when precise", () => {
    const f = 1000 / 60
    expect(cursorDelta({ x: 1, y: 0 }, false, f, true)).toEqual({ x: 6, y: 0 })
    expect(cursorDelta({ x: 0, y: -0.5 }, false, f, true)).toEqual({ x: 0, y: -3 })
    expect(cursorDelta({ x: 1, y: 0 }, true, f, true).x).toBeCloseTo(1.8)
    expect(cursorDelta({ x: 1, y: 0 }, false, 2 * f, true).x).toBe(12)
  })

  it("detects the screen edge", () => {
    expect([5, 100, 395].map((p) => edgeDir(p, 400, 10))).toEqual([-1, 0, 1])
  })
})

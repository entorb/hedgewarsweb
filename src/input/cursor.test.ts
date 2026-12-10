import { describe, expect, it } from "vitest"
import { cursorDelta, edgeDir } from "./cursor.ts"

describe("cursor", () => {
  it("moves 10 px per frame, 3 when precise, cancels opposite keys", () => {
    expect(cursorDelta(new Set(["curRight"]), false, 1000 / 60)).toEqual({ x: 10, y: 0 })
    expect(cursorDelta(new Set(["curUp"]), true, 1000 / 60)).toEqual({ x: 0, y: -3 })
    expect(cursorDelta(new Set(["curLeft", "curRight"]), false, 16)).toEqual({ x: 0, y: 0 })
  })

  it("detects the screen edge", () => {
    expect([5, 100, 395].map((p) => edgeDir(p, 400, 10))).toEqual([-1, 0, 1])
  })
})

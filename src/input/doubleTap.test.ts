import { describe, expect, it } from "vitest"
import { isDoubleTap } from "./doubleTap.ts"

describe("isDoubleTap", () => {
  it("accepts a second press inside the window", () => {
    expect(isDoubleTap(1000, 1250)).toBe(true)
  })
  it("rejects slow and first presses", () => {
    expect(isDoubleTap(1000, 1400)).toBe(false)
    expect(isDoubleTap(Number.NEGATIVE_INFINITY, 5)).toBe(false)
  })
})

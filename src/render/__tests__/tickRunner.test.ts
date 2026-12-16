import { describe, expect, it } from "vitest"
import { createTickRunner } from "../tickRunner.ts"

describe("createTickRunner", () => {
  it("runs whole ms ticks and carries fractions", () => {
    let ticks = 0
    const advance = createTickRunner(() => ticks++)
    expect(advance(16.6)).toBe(16)
    expect(advance(16.6)).toBe(17) // 0.6 + 16.6
    expect(advance(-5)).toBe(0)
    expect(ticks).toBe(33)
  })

  it("caps catch-up and drops the backlog", () => {
    const advance = createTickRunner(() => undefined, 50)
    expect(advance(1000)).toBe(50)
    expect(advance(16)).toBe(16)
  })
})

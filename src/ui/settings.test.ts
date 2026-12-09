import { describe, expect, it } from "vitest"
import { rebind } from "./settings.ts"

describe("rebind", () => {
  it("replaces the action's keys and steals the key from its old action", () => {
    const binds = rebind({ ArrowLeft: "left", KeyA: "left", Space: "attack" }, "left", "Space")
    expect(binds).toEqual({ Space: "left" })
  })
})

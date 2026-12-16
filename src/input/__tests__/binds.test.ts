import { describe, expect, it } from "vitest"
import { defaultBinds } from "../actions.ts"
import { effectiveBinds, keysFor, rebind } from "../binds.ts"

describe("binds", () => {
  it("rebind moves the action and unbinds the displaced one", () => {
    const b = rebind(defaultBinds, "attack", "Enter")
    expect(keysFor(b, "attack")).toEqual(["Enter"])
    expect(keysFor(b, "jump")).toEqual([])
    expect(b.Space).toBeUndefined()
    expect(defaultBinds.Space).toBe("attack")
  })

  it("global overrides default", () => {
    const g = { KeyA: "left" } as const
    expect(effectiveBinds(g)).toBe(g)
    expect(effectiveBinds()).toBe(defaultBinds)
  })
})

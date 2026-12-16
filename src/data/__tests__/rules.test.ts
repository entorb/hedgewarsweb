import { describe, expect, it } from "vitest"
import { ammoDigit, setAmmoDigit, uniqueName } from "../rules.ts"

describe("rules helpers", () => {
  it("edits one digit of a weapon set", () => {
    const a = "1234567890ab".replaceAll(/[ab]/gu, "1") // 12 chars, 3 per part
    const b = setAmmoDigit(a, 2, 1, 7)
    expect(ammoDigit(b, 2, 1)).toBe(7)
    expect(b).toHaveLength(a.length)
    expect(b.slice(0, 6)).toBe(a.slice(0, 6))
    expect(setAmmoDigit(a, 0, 0, 55)[0]).toBe("9")
  })
  it("makes names unique", () => {
    expect(uniqueName("Scheme", ["Scheme", "Scheme 2"])).toBe("Scheme 3")
    expect(uniqueName("A", [])).toBe("A")
  })
})

import { expect, it } from "vitest"
import { tips } from "./tips.ts"

it("has every tip in both languages without key placeholders or markup", () => {
  expect(tips.length).toBeGreaterThan(40)
  for (const t of tips) {
    for (const text of [t.en, t.de]) expect(text).not.toMatch(/[[<]/u)
    expect(t.de).not.toBe("")
  }
})

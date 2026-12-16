import { expect, it } from "vitest"
import { tips as de } from "../lang/de.ts"
import { tips } from "../tips.ts"

it("has every tip in both languages without key placeholders or markup", () => {
  expect(tips.length).toBeGreaterThan(40)
  expect(de).toHaveLength(tips.length)
  for (const text of [...tips, ...de]) expect(text).toMatch(/^[^[<]+$/u)
})

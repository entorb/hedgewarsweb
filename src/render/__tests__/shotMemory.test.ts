import { expect, it } from "vitest"
import { ShotMemory } from "../shotMemory.ts"

it("returns the previous shot's level per team", () => {
  const m = new ShotMemory()
  expect(m.update("a", 5)).toBeUndefined()
  m.update("a", 12)
  expect(m.update("a", -1)).toBe(12)
  expect(m.update("b", 3)).toBeUndefined()
  m.update("b", -1)
  expect(m.update("a", 1)).toBe(12)
})

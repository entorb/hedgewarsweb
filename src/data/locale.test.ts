import { readFileSync } from "node:fs"
import { expect, it } from "vitest"
import { parseLocale, setLocale, tr } from "./locale.ts"

it("parses en.txt sections by id", () => {
  setLocale(parseLocale(readFileSync("original/share/hedgewars/Data/Locale/en.txt", "utf8")))
  expect(tr(0, 0)).toBe("Grenade")
  expect(tr(4, 0).split("|")[0]).toBe("Attack your enemies using a simple grenade.")
  expect(tr(99, 99)).toBe("")
})

it("skips comments and malformed lines", () => {
  expect([...parseLocale("; 00:01=x\r\n00:01=Bomb\r\n0:1=bad\n").entries()]).toEqual([[1, "Bomb"]])
})

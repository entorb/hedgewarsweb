import { readFileSync } from "node:fs"
import { expect, it } from "vitest"
import { mergeEventStrings, parseEventStrings, parseLocale, setLocale, tr } from "../locale.ts"

it("parses en.txt sections by id", () => {
  setLocale(parseLocale(readFileSync("original/share/hedgewars/Data/Locale/en.txt", "utf8")))
  expect(tr(0, 0)).toBe("Grenade")
  expect(tr(4, 0).split("|")[0]).toBe("Attack your enemies using a simple grenade.")
  expect(tr(99, 99)).toBe("")
})

it("skips comments and malformed lines", () => {
  expect([...parseLocale("; 00:01=x\r\n00:01=Bomb\r\n0:1=bad\n").entries()]).toEqual([[1, "Bomb"]])
})

it("keeps English event variants where the language has none", () => {
  expect(mergeEventStrings([["a", "b"], ["c"]], parseEventStrings("02:01=x\n"))).toEqual([
    ["a", "b"],
    ["x"],
  ])
})

it("extends the original event quips in the en/de overlays with valid placeholders", () => {
  for (const l of ["en", "de"]) {
    const orig = parseEventStrings(
      readFileSync(`original/share/hedgewars/Data/Locale/${l}.txt`, "utf8"),
    )
    const over = parseEventStrings(readFileSync(`assets/Data/Locale/${l}.txt`, "utf8"))
    orig.forEach((list, id) => {
      const allowed = new Set(list.flatMap((s) => s.match(/%\d/gu) ?? []))
      expect(over[id]?.length, `${l} 02:${id}`).toBeGreaterThanOrEqual(list.length)
      const bad = (over[id] ?? []).filter((s) =>
        (s.match(/%\d/gu) ?? []).some((p) => !allowed.has(p)),
      )
      expect(bad, `${l} 02:${id}`).toEqual([])
    })
  }
})

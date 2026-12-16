import { readFileSync } from "node:fs"
import { expect, it } from "vitest"
import { parseEventStrings } from "../../data/locale.ts"
import { GetEventString, setEventStrings, TEventId } from "../eventStrings.ts"
import { GetRandom, SetRandomSeed } from "../random.ts"

const en = parseEventStrings(readFileSync("original/share/hedgewars/Data/Locale/en.txt", "utf8"))

it("consumes GetRandom(en.txt variant count) like uLocale.GetEventString", () => {
  setEventStrings(en)
  for (let e = 0; e <= TEventId.eidKingDied; e++) {
    const variants = en[e] ?? []
    SetRandomSeed("{event-seed}", false)
    const i = GetRandom(variants.length)
    const next = GetRandom(1_000_000)
    SetRandomSeed("{event-seed}", false)
    expect(GetEventString(e as TEventId, "Hog")).toBe(variants[i]?.replace("%1", "Hog"))
    expect(GetRandom(1_000_000)).toBe(next)
  }
})

it("falls back to English text without loaded variants, same RNG use", () => {
  setEventStrings([])
  SetRandomSeed("{event-seed}", false)
  expect(GetEventString(TEventId.eidRoundDraw)).toBe("Round draw")
})

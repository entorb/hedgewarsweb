import { expect, it } from "vitest"
import { defaultSchemes } from "../data/presets.ts"
import { schemeInfo, weaponsInfo } from "./rulesInfo.ts"

it("describes preset and custom schemes with their key numbers", () => {
  const [def] = defaultSchemes
  expect(schemeInfo(def)).toBe(
    "Classic rules, good for everyone. 45 s turns · 100 health · Sudden Death after 15 rounds",
  )
  const custom = { ...def, name: "Mine", turntime: 9999 } as typeof def
  expect(schemeInfo(custom)).toMatch(/^No turn limit · /u)
  expect(schemeInfo(undefined)).toBe("")
})

it("describes weapon sets by preset, scheme match or as custom", () => {
  expect(weaponsInfo("Crazy", [])).toBe("Plenty of everything, including the wildest weapons.")
  expect(weaponsInfo("Shoppa", ["Shoppa"])).toBe("Made for the scheme “Shoppa”.")
  expect(weaponsInfo("Highlander", [])).toBe("Made for the game style “Highlander”.")
  expect(weaponsInfo("Mine", [])).toBe("Custom weapon set.")
})

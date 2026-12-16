import { expect, it } from "vitest"
import type { GameSetup } from "../../../data/gameConfig.ts"
import { defaultSchemes } from "../../../data/presets.ts"
import { schemeInfo, setupLines, weaponsInfo } from "../rulesInfo.ts"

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

it("lists scheme, weapons, map and theme, omitting missing names", () => {
  const [scheme] = defaultSchemes
  const map = { theme: "Nature" } as GameSetup["map"]
  const setup = { scheme, map, weaponsName: "Crazy" } as GameSetup
  expect(setupLines(setup)).toEqual(["Scheme: Default", "Weapons: Crazy", "Theme: Nature"])
  expect(setupLines({ ...setup, weaponsName: undefined, map: { ...map, map: "Bamboo" } })).toEqual([
    "Scheme: Default",
    "Map: Bamboo",
    "Theme: Nature",
  ])
})

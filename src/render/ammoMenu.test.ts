import { readFileSync } from "node:fs"
import { expect, it } from "vitest"
import { parseLocale, setLocale } from "../data/locale.ts"
import { ammoName } from "../engine/ammos.ts"
import { TAmmoType } from "../engine/types.ts"
import { setupGame } from "../testing/scenario.ts"
import { menuScale, stepHighlight } from "./ammoMenu.ts"

const rows = [3, 1, 2]

it("steps within a row and wraps", () => {
  expect(stepHighlight(rows, { row: 0, col: 2 }, 1, 0)).toEqual({ row: 0, col: 0 })
  expect(stepHighlight(rows, { row: 0, col: 0 }, -1, 0)).toEqual({ row: 0, col: 2 })
})

it("steps between rows, clamping the column and wrapping", () => {
  expect(stepHighlight(rows, { row: 0, col: 2 }, 0, 1)).toEqual({ row: 1, col: 0 })
  expect(stepHighlight(rows, { row: 0, col: 2 }, 0, -1)).toEqual({ row: 2, col: 1 })
  expect(stepHighlight([], { row: 0, col: 0 }, 0, 1)).toEqual({ row: 0, col: 0 })
})

it("names a weapon by its NameId, not its type", () => {
  setupGame("label")
  setLocale(parseLocale(readFileSync("original/share/hedgewars/Data/Locale/en.txt", "utf8")))
  expect(ammoName(TAmmoType.amBazooka)).toBe("Bazooka")
  expect(ammoName(TAmmoType.amBee)).toBe("Homing Bee")
})

it("scales the menu with the screen height within bounds", () => {
  expect([menuScale(400, false), menuScale(1080, false), menuScale(2160, false)]).toEqual([
    1, 2, 2.5,
  ])
  expect(menuScale(400, true)).toBe(1.5)
})

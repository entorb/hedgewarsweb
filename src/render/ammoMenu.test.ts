import { expect, it } from "vitest"
import { stepHighlight } from "./ammoMenu.ts"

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

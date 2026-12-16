import { expect, it } from "vitest"
import { teamBarsLayout } from "../teamBarsLayout.ts"

const base = { cx: 400, gapL: 0, gapR: 800, nameW: 100, barW: 128 }

it("keeps names and bars at the center when they fit", () => {
  expect(teamBarsLayout(base)).toEqual({ barX: 400, barW: 128, names: true })
})

it("drops names when only the bars fit the gap", () => {
  const l = teamBarsLayout({ ...base, cx: 300, gapL: 140, gapR: 400 })
  expect(l.names).toBe(false)
  expect(l.barW).toBe(128)
  expect(l.barX).toBe(204)
})

it("shrinks the bars to a narrow gap", () => {
  const l = teamBarsLayout({ ...base, gapL: 140, gapR: 240 })
  expect(l).toEqual({ barX: 140, barW: 96, names: false })
})

it("never returns a negative bar width", () => {
  expect(teamBarsLayout({ ...base, cx: 101, gapL: 100, gapR: 102 }).barW).toBe(0)
  expect(teamBarsLayout({ ...base, gapL: 300, gapR: 200 }).barW).toBe(0)
})

// Phase 3b: GenPerlin (uLandGenPerlin). Split from land3b.test.ts so vitest runs it in parallel.
import { beforeEach, describe, expect, it } from "vitest"
import { count, gen, resetLand } from "../../testing/land.ts"
import { lfBasic } from "../consts.ts"
import { TMapGen } from "../types.ts"
import { landState } from "./land.ts"

beforeEach(resetLand)

describe("perlin generator", () => {
  it.each([
    [0, 22], // tunnels: 12 + (12 - 1) = 23, made even
    [4, 44], // medium islands: 28 + ((14 * 1000000 div 24) * 28) div 1000000
    [5, 36], // large islands: 24 + 13 = 37, made even
  ])(
    "GenPerlin filter %i: MaxHedgehogs %i, nothing above minY",
    (filter, hogs) => {
      gen("perlin", TMapGen.mgPerlin, filter)
      expect(landState.MaxHedgehogs).toBe(hogs)
      const { Land, LAND_WIDTH } = landState
      // no generated terrain above minY = 500 (theme objects placed later may reach up there)
      expect(count(Land.subarray(0, 500 * LAND_WIDTH), (v) => v === lfBasic)).toBe(0)
      expect(count(Land, (v) => v === lfBasic)).toBeGreaterThan(0)
    },
    60_000,
  )
})

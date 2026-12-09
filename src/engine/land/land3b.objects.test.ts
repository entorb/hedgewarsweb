// Phase 3b: theme objects placed by GenMap, rqBlurryLand. Split from land3b.test.ts so vitest runs it in parallel.
import { beforeEach, describe, expect, it } from "vitest"
import { count, gen, resetLand } from "../../testing/land.ts"
import { hashTyped } from "../../testing/png.ts"
import { gfDisableLandObjects, lfObject, rqBlurryLand } from "../consts.ts"
import { TMapGen } from "../types.ts"
import { landState } from "./land.ts"

beforeEach(resetLand)

describe("land objects (uLandObjects)", () => {
  it("GenMap places theme objects (deterministic per seed, off with gfDisableLandObjects)", {
    timeout: 120_000,
  }, () => {
    gen("objects", TMapGen.mgRandom, 0)
    const withObjects = hashTyped(landState.Land)
    const objPixels = count(landState.Land, (v) => v === lfObject)
    gen("objects", TMapGen.mgRandom, 0)
    expect(hashTyped(landState.Land)).toBe(withObjects)
    landState.GameFlags = gfDisableLandObjects
    gen("objects", TMapGen.mgRandom, 0)
    expect(count(landState.Land, (v) => v === lfObject)).toBeLessThan(objPixels)
  })
})

describe("rqBlurryLand", () => {
  it("allocates half-res LandPixels and still generates the same Land", { timeout: 60_000 }, () => {
    gen("blurry", TMapGen.mgPerlin, 0)
    const full = hashTyped(landState.Land)
    landState.cReducedQuality = rqBlurryLand
    gen("blurry", TMapGen.mgPerlin, 0)
    const s = landState
    expect(s.LandPixels).toHaveLength((s.LAND_WIDTH >> 1) * (s.LAND_HEIGHT >> 1))
    expect(hashTyped(s.Land)).toBe(full)
    expect(count(s.LandPixels, (v) => v !== 0)).toBeGreaterThan(0)
  })
})

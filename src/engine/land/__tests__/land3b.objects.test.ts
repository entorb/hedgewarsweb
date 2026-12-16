// Phase 3b: theme objects placed by GenMap. Split from land3b.test.ts so vitest runs it in parallel.
import { beforeEach, describe, expect, it } from "vitest"
import { count, gen, resetLand } from "../../../testing/land.ts"
import { hashTyped } from "../../../testing/png.ts"
import { gfDisableLandObjects, lfObject } from "../../consts.ts"
import { TMapGen } from "../../types.ts"
import { landState } from "../land.ts"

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

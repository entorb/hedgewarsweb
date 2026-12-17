// Land checksums vs Pascal 1.0.3 (tmp/golden/land/landgolden.pas via scripts/golden_build.sh):
// GenPreview's generation part per mapgen x filter x seed, FNV-1a 32 over Land words row-major.
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { SetRandomSeed } from "../../random.ts"
import { TMapGen } from "../../types.ts"
import { GenPreview } from "../genMap.ts"
import { landState } from "../land.ts"

interface TLandGolden {
  gen: "random" | "maze" | "perlin"
  filter: number
  seed: string
  w: number
  h: number
  nonzero: number
  fnv: number
}

const golden: TLandGolden[] = JSON.parse(
  readFileSync(new URL("../../__tests__/fixtures/landgolden.json", import.meta.url), "utf8"),
)
const gens = { random: TMapGen.mgRandom, maze: TMapGen.mgMaze, perlin: TMapGen.mgPerlin }

function landDigest(): Omit<TLandGolden, "gen" | "filter" | "seed"> {
  const { Land, LAND_WIDTH: w, LAND_HEIGHT: h } = landState
  let fnv = 2_166_136_261
  let nonzero = 0
  // per word, not per byte like hashTyped: matches the Pascal harness
  for (const v of Land.subarray(0, w * h)) {
    fnv = Math.imul(fnv ^ v, 16_777_619) >>> 0
    if (v !== 0) nonzero += 1
  }
  return { w, h, nonzero, fnv }
}

describe("land generation matches Pascal", () => {
  it.each(golden)("$gen filter $filter seed $seed", ({ gen, filter, seed, ...want }) => {
    const s = landState
    s.cFeatureSize = 12
    s.cReducedQuality = 0
    s.cTemplateFilter = filter
    s.cMapGen = gens[gen]
    SetRandomSeed(seed, false)
    GenPreview()
    expect(landDigest()).toEqual(want)
  })
})

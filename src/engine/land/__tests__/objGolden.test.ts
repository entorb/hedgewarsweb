// uLandObjects vs Pascal 1.0.3 (tmp/golden/land/objgolden.pas via scripts/golden_build.sh): after GenPreview's land gen,
// LoadThemeConfig + AddOnLandObjects(blank LAND-sized surface) + AddObjects; FNV-1a 32 per word, then GetRandom(1e6).
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { loadTheme } from "../../../testing/land.ts"
import { GetRandom, SetRandomSeed } from "../../random.ts"
import { TMapGen } from "../../types.ts"
import { GenPreview } from "../genMap.ts"
import { landState } from "../land.ts"
import { AddObjects, AddOnLandObjects } from "../objects.ts"
import type { TThemeData } from "../theme.ts"
import { LoadThemeConfig } from "../theme.ts"

interface TObjGolden {
  theme: string
  gen: "random" | "maze" | "perlin"
  filter: number
  seed: string
  girders: boolean
  land: number
  pixels: number
  spray: number
  rnd: number
}

const golden: TObjGolden[] = JSON.parse(
  readFileSync(new URL("../../__tests__/fixtures/objgolden.json", import.meta.url), "utf8"),
)
const gens = { random: TMapGen.mgRandom, maze: TMapGen.mgMaze, perlin: TMapGen.mgPerlin }
const themes = new Map<string, TThemeData>()

function fnv(words: Uint16Array | Uint32Array, n: number): number {
  let h = 2_166_136_261
  for (const v of words.subarray(0, n)) h = Math.imul(h ^ v, 16_777_619) >>> 0
  return h
}

describe("land objects match Pascal", () => {
  it.each(golden)(
    "$theme $gen seed $seed",
    ({ theme, gen, filter, seed, ...want }) => {
      const s = landState
      s.GameFlags = 0
      s.cFeatureSize = 12
      s.cReducedQuality = 0
      s.cTemplateFilter = filter
      s.cMapGen = gens[gen]
      SetRandomSeed(seed, false)
      GenPreview()
      const t = themes.get(theme) ?? loadTheme(theme)
      themes.set(theme, t)
      LoadThemeConfig(t)
      const n = s.LAND_WIDTH * s.LAND_HEIGHT
      const surf = { width: s.LAND_WIDTH, height: s.LAND_HEIGHT, pixels: new Uint32Array(n) }
      AddOnLandObjects(surf)
      AddObjects(t.Girder)
      expect({
        girders: s.hasGirders,
        land: fnv(s.Land, n),
        pixels: fnv(s.LandPixels, n),
        spray: fnv(surf.pixels, n),
        rnd: GetRandom(1_000_000),
      }).toEqual(want)
    },
    30_000,
  ) // 4096-wide maps take ~6 s per case under full-suite load
})

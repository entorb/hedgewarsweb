// Shared fixtures of the land3b*.test.ts files (split so vitest runs the slow generators in parallel).
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { lfBasic } from "../engine/consts.ts"
import { GenMap } from "../engine/land/genMap.ts"
import { landState } from "../engine/land/land.ts"
import type { TRgbaImage } from "../engine/land/surface.ts"
import { type TThemeData, themeImageNames } from "../engine/land/theme.ts"
import { SetRandomSeed } from "../engine/random.ts"
import { TMapGen } from "../engine/types.ts"
import { decodePng, hashTyped } from "./png.ts"

export const DATA = join(import.meta.dirname, "../../original/share/hedgewars/Data")
const png = (path: string): TRgbaImage | undefined => {
  if (!existsSync(path)) return undefined
  const img = decodePng(readFileSync(path))
  return { width: img.width, height: img.height, pixels: new Uint32Array(img.data.slice().buffer) }
}

export const mustPng = (path: string): TRgbaImage => {
  const img = png(path)
  if (!img) throw new Error(`missing ${path}`)
  return img
}

// what render/themeLoader does in the browser
export function loadTheme(name: string): TThemeData {
  const dir = join(DATA, "Themes", name)
  const cfg = readFileSync(join(dir, "theme.cfg"), "utf8")
  const { required, optional } = themeImageNames(cfg)
  const images = new Map<string, TRgbaImage>()
  for (const n of required) images.set(n, mustPng(join(dir, `${n}.png`)))
  for (const n of optional) {
    const img = png(join(dir, `${n}.png`))
    if (img) images.set(n, img)
  }
  return {
    LandTex: mustPng(join(dir, "LandTex.png")),
    LandBackTex: png(join(dir, "LandBackTex.png")),
    Border: png(join(dir, "Border.png")),
    Girder: png(join(dir, "Girder.png")) ?? mustPng(join(DATA, "Graphics/Girder.png")),
    cfg,
    images,
  }
}

export const nature = loadTheme("Nature")

export const gen = (seed: string, mapgen: TMapGen, filter: number, theme = nature): void => {
  SetRandomSeed(seed, false)
  landState.cMapGen = mapgen
  landState.cTemplateFilter = filter
  GenMap(theme)
}

export const count = (arr: Iterable<number>, pred: (v: number) => boolean): number => {
  let n = 0
  for (const v of arr) if (pred(v)) n++
  return n
}

export function resetLand(): void {
  const s = landState
  s.GameFlags = 0
  s.cFeatureSize = 12
  s.cReducedQuality = 0
  s.cMapGen = TMapGen.mgRandom
}

// One GenMap case per test file: vitest runs files in parallel, the tests inside a file one after another.
// Returns the failed checks, test asserts `toEqual([])`.
export function mazeProblems(filter: number): string[] {
  resetLand()
  gen("maze", TMapGen.mgMaze, filter)
  const { Land, MaxHedgehogs } = landState
  const h = hashTyped(Land)
  const solid = count(Land, (v) => v !== 0) / Land.length
  const problems: string[] = []
  if (MaxHedgehogs !== 32) problems.push(`MaxHedgehogs ${MaxHedgehogs}`)
  // biome-ignore lint/suspicious/noUnnecessaryConditions: GenMaze sets it, biome sees only the false initializer
  if (!landState.hasGirders) problems.push("no girders")
  if (solid <= 0.1 || solid >= 0.9) problems.push(`solid share ${solid}`)
  gen("maze", TMapGen.mgMaze, filter)
  if (hashTyped(landState.Land) !== h) problems.push("not deterministic")
  return problems
}

export function perlinProblems(filter: number, hogs: number): string[] {
  resetLand()
  gen("perlin", TMapGen.mgPerlin, filter)
  const { Land, LAND_WIDTH, MaxHedgehogs } = landState
  const problems: string[] = []
  if (MaxHedgehogs !== hogs) problems.push(`MaxHedgehogs ${MaxHedgehogs}`)
  // no generated terrain above minY = 500 (theme objects placed later may reach up there)
  if (count(Land.subarray(0, 500 * LAND_WIDTH), (v) => v === lfBasic) > 0)
    problems.push("land above minY")
  if (count(Land, (v) => v === lfBasic) === 0) problems.push("no land")
  return problems
}

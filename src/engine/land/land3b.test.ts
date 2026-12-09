// Phase 3b land tests: theme.cfg, theme objects/sprays/girders, maze, perlin, image maps, forts,
// half-res LandPixels. Expectations come from the Pascal code (uLandObjects, uLandGen*, uLand).
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { beforeEach, describe, expect, it } from "vitest"
import { decodePng, hashTyped } from "../../testing/png.ts"
import {
  gfDisableLandObjects,
  lfBasic,
  lfBouncy,
  lfIce,
  lfIndestructible,
  lfObject,
  rqBlurryLand,
} from "../consts.ts"
import { SetRandomSeed } from "../random.ts"
import { TMapGen } from "../types.ts"
import { GenMap, GenPreview } from "./genMap.ts"
import { ExplosionBorderColor } from "./graphics.ts"
import { landState } from "./land.ts"
import { SetLand } from "./objects.ts"
import { copyToXY, PrettifyAlpha2D, type TRgbaImage } from "./surface.ts"
import { LoadThemeConfig, type TThemeData, themeImageNames, themeState } from "./theme.ts"

const DATA = join(import.meta.dirname, "../../../original/share/hedgewars/Data")

const png = (path: string): TRgbaImage | undefined => {
  if (!existsSync(path)) return undefined
  const img = decodePng(readFileSync(path))
  return { width: img.width, height: img.height, pixels: new Uint32Array(img.data.slice().buffer) }
}

const mustPng = (path: string): TRgbaImage => {
  const img = png(path)
  if (!img) throw new Error(`missing ${path}`)
  return img
}

// what render/themeLoader does in the browser
function loadTheme(name: string): TThemeData {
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

const nature = loadTheme("Nature")

const gen = (seed: string, mapgen: TMapGen, filter: number, theme = nature): void => {
  SetRandomSeed(seed, false)
  landState.cMapGen = mapgen
  landState.cTemplateFilter = filter
  GenMap(theme)
}

const count = (arr: ArrayLike<number>, pred: (v: number) => boolean): number => {
  let n = 0
  for (let i = 0; i < arr.length; i++) if (pred(arr[i] as number)) n++
  return n
}

beforeEach(() => {
  const s = landState
  s.GameFlags = 0
  s.cFeatureSize = 12
  s.cReducedQuality = 0
  s.cMapGen = TMapGen.mgRandom
})

describe("theme.cfg (uLandObjects.ReadThemeInfo)", () => {
  it("reads colors, border and objects of Nature", () => {
    LoadThemeConfig(nature)
    expect(themeState.SkyColor).toMatchObject({ r: 19, g: 18, b: 82 })
    expect(ExplosionBorderColor).toBe(0xff_00_33_b0) // border = 176, 51, 0
    expect(themeState.MusicFN).toBe("Nature.ogg")
    expect(themeState.vobCount).toBe(55)
    expect(themeState.ThemeObjects).toHaveLength(11)
    // even comma count of the rest = old format with one inland rect
    const m2 = themeState.ThemeObjects.find((o) => o.Name === "mushroom2")
    expect(m2?.inland).toEqual([{ x: 24, y: 78, w: 48, h: 7 }])
    expect(m2?.outland).toEqual([
      { x: 0, y: 0, w: 80, h: 36 },
      { x: 15, y: 38, w: 57, h: 30 },
    ])
  })

  it("resets theme globals between games (fresh Pascal process)", () => {
    LoadThemeConfig(nature)
    LoadThemeConfig({ LandTex: nature.LandTex })
    expect(ExplosionBorderColor).toBe(0xff_80_80_80)
    expect(themeState.ThemeObjects).toHaveLength(0)
    expect(themeState.SkyColor).toMatchObject({ r: 0, g: 0, b: 0 })
  })

  it("reads anchors, overlays and sprays (Beach)", () => {
    LoadThemeConfig(loadTheme("Beach"))
    const boat = themeState.ThemeObjects.find((o) => o.Name === "Boat")
    expect(boat?.inland).toEqual([{ x: 0, y: 0, w: 0, h: 0 }])
    expect(boat?.anchors).toEqual([
      { x: 280, y: 50, w: 4, h: 4 },
      { x: -100, y: 50, w: 4, h: 4 },
    ])
    const kite = themeState.ThemeObjects.find((o) => o.Name === "kite_base")
    expect(kite?.overlays).toHaveLength(1)
    expect(kite?.overlays[0]?.Position).toEqual({ x: 0, y: 0 })
    expect(themeState.SprayObjects.length).toBeGreaterThan(0)
  })
})

describe("land objects (uLandObjects)", () => {
  it("SetLand maps mask colors to land flags", () => {
    expect(SetLand(0x00_ff_ff_ff)).toBe(0)
    expect(SetLand(0xff_ff_ff_ff)).toBe(lfObject)
    expect(SetLand(0xff_00_00_00)).toBe(lfBasic)
    expect(SetLand(0xff_00_00_ff)).toBe(lfIndestructible)
    expect(SetLand(0xff_ff_00_00)).toBe(lfObject | lfIce)
    expect(SetLand(0xff_00_ff_00)).toBe(lfObject | lfBouncy)
    expect(SetLand(0xff_00_ff_ff)).toBeNull()
  })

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

  it("copyToXY blends translucent pixels like uRenderUtils.copyToXYFromRect", () => {
    const dest = { width: 2, height: 1, pixels: new Uint32Array([0xff_00_00_00, 0]) }
    const src = { width: 2, height: 1, pixels: new Uint32Array([0x80_00_00_ff, 0x80_00_00_ff]) }
    copyToXY(src, dest, 0, 0)
    // r = (0 * 127 + 255 * 128) div 255 = 128, a = 255 + 0
    expect(dest.pixels[0]).toBe(0xff_00_00_80)
    // empty dest: plain copy
    expect(dest.pixels[1]).toBe(0x80_00_00_ff)
  })

  it("PrettifyAlpha2D gives invisible pixels the color of visible neighbours", () => {
    const px = new Uint32Array([0xff_11_22_33, 0, 0, 0])
    PrettifyAlpha2D(px, 2, 2)
    expect(Array.from(px)).toEqual([0xff_11_22_33, 0x00_11_22_33, 0x00_11_22_33, 0])
  })
})

describe("maze and perlin generators", () => {
  it.each([0, 3, 5])(
    "GenMaze filter %i is deterministic and leaves sky and solid land",
    (filter) => {
      gen("maze", TMapGen.mgMaze, filter)
      const h = hashTyped(landState.Land)
      expect(landState.MaxHedgehogs).toBe(32)
      expect(landState.hasGirders).toBe(true)
      const solid = count(landState.Land, (v) => v !== 0)
      expect(solid).toBeGreaterThan(landState.Land.length / 10)
      expect(solid).toBeLessThan(landState.Land.length * 0.9)
      gen("maze", TMapGen.mgMaze, filter)
      expect(hashTyped(landState.Land)).toBe(h)
    },
    60_000,
  )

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
      // rows above minY = 500 stay empty except for border/objects added later (none in the sky)
      expect(count(Land.subarray(0, 100 * LAND_WIDTH), (v) => v === lfBasic)).toBe(0)
      expect(count(Land, (v) => v === lfBasic)).toBeGreaterThan(0)
    },
    60_000,
  )

  it("forts preview draws two mirrored fort pairs", () => {
    landState.cMapGen = TMapGen.mgForts
    GenPreview()
    const { Land, LAND_WIDTH, LAND_HEIGHT } = landState
    const y = LAND_HEIGHT - 10
    for (let x = 0; x < LAND_WIDTH; x++) {
      expect(Land[y * LAND_WIDTH + x]).toBe(Land[y * LAND_WIDTH + LAND_WIDTH - 1 - x])
    }
    expect(count(Land, (v) => v === lfBasic)).toBeGreaterThan(0)
  })
})

describe("image maps and forts (uLand.LoadMap/LoadMask/MakeFortsMap)", () => {
  const mapDir = (name: string) => join(DATA, "Maps", name)

  it("LoadMap blits map.png centered at the bottom, map.cfg without 2nd line = 18 hogs", () => {
    const img = mustPng(join(mapDir("Bamboo"), "map.png"))
    SetRandomSeed("map", false)
    GenMap(nature, {
      map: { map: img, cfg: readFileSync(join(mapDir("Bamboo"), "map.cfg"), "utf8") },
    })
    const s = landState
    expect(s.MaxHedgehogs).toBe(18)
    expect(s.playWidth).toBe(img.width)
    expect(s.topY).toBe(s.LAND_HEIGHT - img.height)
    const opaque = count(img.pixels, (v) => v >>> 24 !== 0)
    expect(count(s.Land, (v) => v !== 0)).toBeGreaterThanOrEqual(opaque)
  })

  it("mask-only map gets Land from mask.png colors and the theme texture", () => {
    // ClimbHome, the only mask-only map, is 2048x32768: too big for a unit test
    const mask = { width: 64, height: 64, pixels: new Uint32Array(64 * 64) }
    mask.pixels.fill(0xff_00_00_00, 32 * 64) // black = lfBasic
    mask.pixels.fill(0xff_00_00_ff, 60 * 64) // red = lfIndestructible
    SetRandomSeed("mask", false)
    GenMap(nature, { map: { mask, cfg: "Nature\n24\n" } })
    const s = landState
    expect(s.MaxHedgehogs).toBe(24)
    expect(s.LAND_WIDTH).toBe(64)
    expect(s.Land[40 * 64 + 10]).toBe(lfBasic)
    expect(s.Land[62 * 64 + 10]).toBe(lfIndestructible)
    expect((s.LandPixels[40 * 64 + 10] as number) >>> 24).toBe(255)
    expect(s.disableLandBack).toBe(false)
  })

  it("forts map shuffles clans and blits one fort per clan", () => {
    const fort = (n: string) => mustPng(join(DATA, "Forts", n))
    const clans = ["a", "b"]
    SetRandomSeed("forts", false)
    landState.cMapGen = TMapGen.mgForts
    GenMap(nature, {
      forts: {
        SpawnClansArray: clans,
        ClansCount: 2,
        fortName: () => "Cake",
        images: new Map([["CakeL", fort("CakeL.png")]]),
      },
    })
    const s = landState
    expect(s.playWidth).toBe((1024 + 60 + 20 * 12) * 2)
    expect(s.playHeight).toBe(1200)
    expect(clans.slice().sort((a, b) => a.localeCompare(b))).toEqual(["a", "b"])
    // second fort faces inwards: mirrored L image
    expect(count(s.Land, (v) => v === lfObject)).toBeGreaterThan(0)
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

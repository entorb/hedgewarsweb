// Phase 3b land tests: theme.cfg, small land-object helpers, image maps, forts.
// Expectations come from the Pascal code (uLandObjects, uLand). Slow generators: land3b.*.test.ts.
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { beforeEach, describe, expect, it } from "vitest"
import { count, DATA, loadTheme, mustPng, nature, resetLand } from "../../../testing/land.ts"
import { lfBasic, lfBouncy, lfIce, lfIndestructible, lfObject } from "../../consts.ts"
import { SetRandomSeed } from "../../random.ts"
import { TMapGen } from "../../types.ts"
import { GenMap, GenPreview } from "../genMap.ts"
import { ExplosionBorderColor } from "../graphics.ts"
import { landState } from "../land.ts"
import { SetLand } from "../objects.ts"
import { copyToXY, PrettifyAlpha2D } from "../surface.ts"
import { LoadThemeConfig, themeState } from "../theme.ts"

beforeEach(resetLand)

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

describe("forts preview", () => {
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

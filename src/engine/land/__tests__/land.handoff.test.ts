// Acceptance tests for the phase 3a land port (DONE.md §11). No reference engine, so expectations
// come from the Pascal code (uLand*.pas) and structural invariants; determinism is checked per seed.
import { beforeEach, describe, expect, it } from "vitest"
import { hashTyped } from "../../../testing/png.ts"
import {
  cMaxEdgePoints,
  gfBorder,
  gfShoppaBorder,
  lfBasic,
  lfDamaged,
  lfIndestructible,
  lfObject,
} from "../../consts.ts"
import { _0_2 } from "../../fixedConsts.ts"
import { GetRandom, SetRandomSeed } from "../../random.ts"
import { GenMap } from "../genMap.ts"
import { GenTemplated, SelectTemplate } from "../genTemplated.ts"
import {
  DrawExplosion,
  DrawLine,
  FillRoundInLand,
  fillType,
  setLandBackSurface,
} from "../graphics.ts"
import { landState, ResizeLand, toPowerOf2 } from "../land.ts"
import { GenLandSurface } from "../landSurface.ts"
import { BezierizeEdge, FillLand, type TPixAr } from "../outline.ts"
import {
  CavernTemplates,
  EdgeTemplates,
  GroupedTemplatesCount,
  LargeTemplates,
  MediumTemplates,
  NTPX,
  SmallTemplates,
  WackyTemplates,
} from "../templates.ts"
import type { TThemeData } from "../theme.ts"

const flatTex = (color: number): TThemeData => ({
  LandTex: { width: 1, height: 1, pixels: new Uint32Array([color]) },
  Girder: { width: 16, height: 8, pixels: new Uint32Array(16 * 8).fill(0xff_00_ff_00) },
})

const resetLand = (w: number, h: number): void => {
  ResizeLand(w, h)
  const s = landState
  s.leftX = 0
  s.rightX = w - 1
  s.topY = 0
  s.hasBorder = false
  s.GameFlags = 0
  s.cTemplateFilter = 0
  s.cFeatureSize = 12
  setLandBackSurface(null)
}

const genTemplate = (seed: string): void => {
  SetRandomSeed(seed, false)
  landState.cTemplateFilter = 0
  GenTemplated(EdgeTemplates[SelectTemplate()] as (typeof EdgeTemplates)[number])
}

beforeEach(() => resetLand(64, 64))

describe("land storage (uLandUtils.ResizeLand)", () => {
  it("rounds width/height up to powers of two and sets LAND_WIDTH_MASK/LAND_HEIGHT_MASK", () => {
    expect(toPowerOf2(1)).toBe(1)
    expect(toPowerOf2(1424)).toBe(2048)
    expect(toPowerOf2(3072)).toBe(4096)
    expect(toPowerOf2(4096)).toBe(4096)

    ResizeLand(3072, 1424)
    const s = landState
    expect(s.LAND_WIDTH).toBe(4096)
    expect(s.LAND_HEIGHT).toBe(2048)
    expect(s.LAND_WIDTH_MASK).toBe(~(4096 - 1))
    expect(s.LAND_HEIGHT_MASK).toBe(~(2048 - 1))
    expect(s.cWaterLine).toBe(2048)
    // mask keeps the power-of-two width, clears everything below it
    expect(s.LAND_WIDTH & s.LAND_WIDTH_MASK).toBe(s.LAND_WIDTH)
    expect((s.LAND_WIDTH - 1) & s.LAND_WIDTH_MASK).toBe(0)
  })

  it("allocates Land (Uint16Array) and LandPixels (Uint32Array, LandView byte order)", () => {
    ResizeLand(300, 100)
    const s = landState
    expect(s.Land).toBeInstanceOf(Uint16Array)
    expect(s.LandPixels).toBeInstanceOf(Uint32Array)
    expect(s.Land).toHaveLength(512 * 128)
    expect(s.LandPixels).toHaveLength(512 * 128)
    expect(s.LandDirty).toHaveLength((128 >> 5) * (512 >> 5))
    // LandView uploads pixels as RGBA bytes; a fully opaque white pixel is 0xFFFFFFFF, red is 0xFF0000FF
    s.LandPixels[0] = 0xff_00_00_ff
    expect(new Uint8Array(s.LandPixels.buffer, 0, 4)).toEqual(new Uint8Array([255, 0, 0, 255]))
  })
})

describe("template generator (uLand.SelectTemplate, uLandGenTemplateBased, uLandOutline)", () => {
  it("template table generated from uLandTemplates.pas has 47 entries + filter groups", () => {
    expect(EdgeTemplates).toHaveLength(47)
    expect(SmallTemplates).toHaveLength(3)
    expect(MediumTemplates).toHaveLength(19)
    expect(LargeTemplates).toHaveLength(18)
    expect(CavernTemplates).toHaveLength(6)
    expect(WackyTemplates).toHaveLength(5)
    expect(GroupedTemplatesCount).toBe(51)
    for (const t of EdgeTemplates) {
      expect(t.BasePoints.at(-1)?.x).toBe(NTPX)
      expect(t.FillPoints.length).toBeGreaterThan(0)
      expect(t.TemplateWidth).toBeGreaterThan(0)
    }
  })

  it("SelectTemplate per filter 0..5 consumes RNG exactly as Pascal (filter 0 draws group first)", () => {
    const groups = [
      SmallTemplates,
      MediumTemplates,
      LargeTemplates,
      CavernTemplates,
      WackyTemplates,
    ]
    // Pascal: l := getRandom(GroupedTemplatesCount); repeat inc(filter); dec(l, TemplateCounts[filter]) until l < 0
    SetRandomSeed("select", false)
    let l = GetRandom(GroupedTemplatesCount)
    let filter = 0
    do {
      filter++
      l -= groups[filter - 1]?.length ?? 0
    } while (l >= 0)
    const expected = groups[filter - 1]?.[GetRandom(groups[filter - 1]?.length ?? 1)]

    SetRandomSeed("select", false)
    landState.cTemplateFilter = 0
    const idx = SelectTemplate()
    expect(landState.cTemplateFilter).toBe(filter)
    expect(idx).toBe(expected)

    for (let f = 1; f <= 5; f++) {
      landState.cTemplateFilter = f
      expect(groups[f - 1]).toContain(SelectTemplate())
    }
  })

  it("GenTemplated is deterministic: same seed → same hashTyped(Land) snapshot", () => {
    genTemplate("determinism")
    const first = hashTyped(landState.Land)
    expect(landState.Land.some((v) => v === lfBasic)).toBe(true)
    genTemplate("determinism")
    expect(hashTyped(landState.Land)).toBe(first)
  })

  it("different seeds → different Land hashes", () => {
    genTemplate("seed-a")
    const a = hashTyped(landState.Land)
    genTemplate("seed-b")
    expect(hashTyped(landState.Land)).not.toBe(a)
  })

  it("FillLand flood fill clears the template's fill points region only", () => {
    resetLand(16, 16)
    const s = landState
    s.Land.fill(lfBasic)
    for (let x = 0; x < 16; x++) s.Land[8 * 16 + x] = 0 // wall
    FillLand(4, 4, 0, 0x20_00)
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 16; x++) expect(s.Land[y * 16 + x]).toBe(0x20_00)
    }
    for (let y = 9; y < 16; y++) {
      for (let x = 0; x < 16; x++) expect(s.Land[y * 16 + x]).toBe(lfBasic)
    }
  })

  it("cavern (filter 4) / invert: land outside topY/leftX/rightX is 0", () => {
    SetRandomSeed("cavern", false)
    landState.cTemplateFilter = 4
    const t = EdgeTemplates[CavernTemplates[0] as number] as (typeof EdgeTemplates)[number]
    GenTemplated(t)
    const s = landState
    expect(s.hasBorder).toBe(true)
    let filled = 0
    for (let y = 0; y < s.LAND_HEIGHT; y += 7) {
      for (let x = 0; x < s.LAND_WIDTH; x += 7) {
        const outside = y < s.topY || x < s.leftX || x > s.rightX
        if (outside && s.Land[y * s.LAND_WIDTH + x] !== 0) filled++
      }
    }
    expect(filled).toBe(0)
  })

  it("BezierizeEdge never exceeds cMaxEdgePoints", () => {
    const pa: TPixAr = { Count: 0, ar: [] }
    const n = 20_000
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      pa.ar[i] = {
        x: Math.round(1000 + 500 * Math.cos(a)),
        y: Math.round(1000 + 500 * Math.sin(a)),
      }
    }
    pa.ar[n] = { x: NTPX, y: 0 }
    pa.Count = n + 1
    BezierizeEdge(pa, _0_2)
    expect(pa.Count).toBeLessThanOrEqual(cMaxEdgePoints)
  })
})

describe("land surface + borders (uLand.GenLandSurface, GenMap)", () => {
  it("ColorizeLandFast tiles LandTex.png over every lfBasic pixel", () => {
    resetLand(4, 4)
    const s = landState
    const tex = [0xff_00_00_01, 0xff_00_00_02, 0xff_00_00_03, 0xff_00_00_04]
    s.Land.fill(0)
    s.Land[0] = lfBasic
    s.Land[1 * 4 + 1] = lfBasic
    s.Land[3 * 4 + 2] = lfBasic
    GenLandSurface({ LandTex: { width: 2, height: 2, pixels: new Uint32Array(tex) } })
    expect(s.LandPixels[0]).toBe(tex[0])
    expect(s.LandPixels[1 * 4 + 1]).toBe(tex[3])
    expect(s.LandPixels[3 * 4 + 2]).toBe(tex[(3 % 2) * 2 + (2 % 2)])
    expect(s.LandPixels[2]).toBe(0)
  })

  it("DrawBorderFromImage applies Border.png top/bottom strips (16 px)", () => {
    resetLand(4, 64)
    const s = landState
    const border = new Uint32Array(2 * 32)
    for (let y = 0; y < 32; y++)
      border.fill(y < 16 ? 0xff_00_00_ff : 0xff_00_ff_00, y * 2, y * 2 + 2)
    s.Land.fill(0)
    for (let y = 10; y <= 40; y++) s.Land[y * 4 + 1] = lfBasic
    GenLandSurface({
      LandTex: flatTex(0xff_11_22_33).LandTex,
      Border: { width: 2, height: 32, pixels: border },
    })
    // bottom strip (Border rows 16..31) at yd - 15, then the top strip (rows 0..15) overwrites its first row
    expect(s.LandPixels[10 * 4 + 1]).toBe(0xff_00_00_ff)
    expect(s.LandPixels[25 * 4 + 1]).toBe(0xff_00_00_ff)
    expect(s.LandPixels[30 * 4 + 1]).toBe(0xff_00_ff_00)
    expect(s.LandPixels[9 * 4 + 1]).toBe(0)
  })

  it("rim pass marks the empty pixel under a lfBasic pixel even without side neighbours (Pascal precedence)", () => {
    resetLand(8, 8)
    const s = landState
    s.Land.fill(0)
    s.Land[2 * 8 + 4] = lfBasic
    GenLandSurface(flatTex(0xff_11_22_33))
    expect(s.Land[3 * 8 + 4]).toBe(lfObject)
    expect(s.LandPixels[3 * 8 + 4]).toBe(0x80_11_22_33)
  })

  it("gfShoppaBorder stripes land edges (DrawShoppaBorder) and leaves the inside textured", () => {
    resetLand(16, 64)
    const s = landState
    s.GameFlags = gfShoppaBorder
    s.Land.fill(0)
    s.Land.fill(lfBasic, 20 * 16)
    GenLandSurface(flatTex(0xff_11_22_33))
    expect(s.LandPixels[20 * 16 + 8]).toBe(0xff_00_ff_ff) // (8 + 20) and 16 <> 0: yellow
    expect(s.LandPixels[30 * 16 + 2]).toBe(0xff_00_00_00) // horizontal pass from the row start: (2 + 30) and 16 = 0
    expect(s.LandPixels[40 * 16 + 8]).toBe(0xff_11_22_33)
  })

  it("GenMap clears LandPixels left over from a previous map of the same size", {
    timeout: 60_000,
  }, () => {
    const s = landState
    s.GameFlags = 0
    s.cTemplateFilter = 0
    SetRandomSeed("stale", false)
    GenMap(flatTex(0xff_11_22_33))
    s.LandPixels.fill(0xff_ff_ff_ff)
    SetRandomSeed("stale", false)
    s.cTemplateFilter = 0
    GenMap(flatTex(0xff_11_22_33))
    const empty = s.Land.indexOf(0)
    expect(s.LandPixels[empty]).toBe(0)
  })

  it("hasBorder paints 6 px lfIndestructible black/yellow stripes (32 px period)", {
    timeout: 60_000,
  }, () => {
    SetRandomSeed("border", false)
    const s = landState
    s.GameFlags = gfBorder
    s.cTemplateFilter = 0
    GenMap(flatTex(0xff_11_22_33))
    expect(s.hasBorder).toBe(true)
    const w = s.LAND_WIDTH
    for (let y = s.topY; y < s.topY + 6; y++) {
      expect(s.Land[y * w + s.leftX]).toBe(lfIndestructible)
      expect(s.LandPixels[y * w + s.leftX]).toBe(
        (y + s.leftX) % 32 < 16 ? 0xff_00_00_00 : 0xff_00_ff_ff,
      )
    }
    expect(s.Land[0]).toBe(lfIndestructible)
    expect(s.Land[(s.LAND_HEIGHT - 1) * w + 0]).toBe(lfIndestructible)
  })
})

describe("land graphics (uLandGraphics)", () => {
  it("DrawLine matches Pascal Bresenham endpoints", () => {
    resetLand(8, 8)
    const s = landState
    s.Land.fill(0)
    DrawLine(0, 0, 7, 7, lfBasic)
    for (let i = 0; i < 8; i++) expect(s.Land[i * 8 + i]).toBe(lfBasic)
    s.Land.fill(0)
    DrawLine(7, 2, 0, 2, lfBasic)
    for (let x = 0; x < 8; x++) expect(s.Land[2 * 8 + x]).toBe(lfBasic)
  })

  it("FillRoundInLand returns count of changed pixels, skips lfIndestructible", () => {
    resetLand(16, 16)
    const s = landState
    s.Land.fill(lfBasic)
    s.Land[8 * 16 + 8] = lfIndestructible
    const n = FillRoundInLand(8, 8, 3, 0)
    expect(n).toBeGreaterThan(0)
    expect(s.Land[8 * 16 + 8]).toBe(lfIndestructible)
    expect(s.Land[8 * 16 + 5]).toBe(0)
    expect(FillRoundInLand(8, 8, 3, 0)).toBe(0)
  })

  it("DrawExplosion clears circle, leaves border color ring, returns the changed rect", () => {
    resetLand(64, 64)
    const s = landState
    s.Land.fill(lfBasic)
    s.LandPixels.fill(0xff_80_80_80)
    const rect = DrawExplosion(32, 32, 10)
    expect(s.Land[32 * 64 + 32]).toBe(0)
    expect(s.Land[32 * 64 + 5]).toBe(lfBasic)
    // radius + 4 ring keeps lfBasic, gets lfDamaged and ExplosionBorderColor
    expect(s.Land[18 * 64 + 32]).toBe(lfBasic | lfDamaged)
    expect(s.LandPixels[18 * 64 + 32]).toBe(0xff_80_80_80)
    expect(rect).toMatchObject({ x: 17, y: 17, w: 30, h: 30 })
    // Pascal result: background pixels drawn = distinct pixels of the radius-10 circle
    s.Land.fill(lfBasic)
    expect(rect.count).toBe(FillRoundInLand(32, 32, 10, 0))
  })

  it("backgroundPixel refills the hole from LandBackTex", () => {
    resetLand(64, 64)
    const s = landState
    s.Land.fill(lfBasic)
    s.LandPixels.fill(0xff_80_80_80)
    setLandBackSurface({ width: 1, height: 1, pixels: new Uint32Array([0xff_12_34_56]) })
    DrawExplosion(32, 32, 10)
    expect(s.LandPixels[32 * 64 + 32]).toBe(0xff_12_34_56)
    expect(fillType.backgroundPixel).toBe(1)
  })
})

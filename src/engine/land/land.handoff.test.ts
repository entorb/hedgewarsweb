// PORT-HANDOFF(phase3a): acceptance tests for the land port, to be filled by the model doing the
// Pascal → TS translation (PLAN.md §11). Helpers: src/testing/png.ts (hashTyped, maskToImage,
// pixelsToImage, encodePng/decodePng, diffImages). Dump images to tmp/ when debugging.
import { describe, it } from "vitest"

describe("land storage (uLandUtils.ResizeLand)", () => {
  it.todo("rounds width/height up to powers of two and sets LAND_WIDTH_MASK/LAND_HEIGHT_MASK")
  it.todo("allocates Land (Uint16Array) and LandPixels (Uint32Array, LandView byte order)")
})

describe("template generator (uLand.SelectTemplate, uLandGenTemplateBased, uLandOutline)", () => {
  it.todo("template table generated from uLandTemplates.pas has 47 entries + filter groups")
  it.todo(
    "SelectTemplate per filter 0..5 consumes RNG exactly as Pascal (filter 0 draws group first)",
  )
  it.todo("GenTemplated is deterministic: same seed → same hashTyped(Land) snapshot")
  it.todo("different seeds → different Land hashes")
  it.todo("FillLand flood fill clears the template's fill points region only")
  it.todo("cavern (filter 4) / invert: land outside topY/leftX/rightX is 0")
  it.todo("BezierizeEdge never exceeds cMaxEdgePoints")
})

describe("land surface + borders (uLand.GenLandSurface, GenMap)", () => {
  it.todo("ColorizeLandFast tiles LandTex.png over every lfBasic pixel")
  it.todo("DrawBorderFromImage applies Border.png top/bottom strips (16 px)")
  it.todo("hasBorder paints 6 px lfIndestructible black/yellow stripes (32 px period)")
})

describe("land graphics (uLandGraphics)", () => {
  it.todo("DrawLine matches Pascal Bresenham endpoints")
  it.todo("FillRoundInLand returns count of changed pixels, skips lfIndestructible")
  it.todo("DrawExplosion clears circle, leaves border color ring, returns erased count")
})

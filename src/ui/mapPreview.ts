// Map preview for the setup screen: generates the land mask like the engine's preview mode
// (hwengine.pas GenLandPreview) and draws it into a 256×128 canvas.

import type { MapSettings } from "../data/gameConfig.ts"
import { GenTemplated, SelectTemplate } from "../engine/land/genTemplated.ts"
import { landState } from "../engine/land/land.ts"
import { EdgeTemplates } from "../engine/land/templates.ts"
import { SetRandomSeed } from "../engine/random.ts"
import { TMapGen, TWorldEdge } from "../engine/types.ts"

export const PREVIEW_W = 256
export const PREVIEW_H = 128

// uLand.pas:1006 GenPreviewAlpha, scaling part: Land → 256×128 coverage (0..255)
function previewAlpha(): Uint8Array {
  const { LAND_WIDTH, LAND_HEIGHT, cMapGen } = landState
  let rh = LAND_HEIGHT
  let rw = LAND_WIDTH
  if (cMapGen !== TMapGen.mgDrawn) {
    rh = Math.max(LAND_HEIGHT, 2048)
    rw = Math.max(LAND_WIDTH, 4096)
  }
  if (rw < rh * 2) rw = rh * 2
  if (rh < Math.trunc(rw / 2)) rh = rw * 2
  const ox = Math.trunc((rw - LAND_WIDTH) / 2)
  const oy = rh - LAND_HEIGHT
  const lh = Math.trunc(rh / PREVIEW_H)
  const lw = Math.trunc(rw / PREVIEW_W)
  const out = new Uint8Array(PREVIEW_W * PREVIEW_H)
  for (let y = 0; y < PREVIEW_H; y++) {
    for (let x = 0; x < PREVIEW_W; x++) {
      const t = countLand(x * lw - ox, y * lh - oy, lw, lh)
      out[y * PREVIEW_W + x] = Math.trunc((t * 255) / (lh * lw))
    }
  }
  return out
}

// land pixels in a w×h block, outside of Land counts as air
function countLand(x0: number, y0: number, w: number, h: number): number {
  const { Land, LAND_WIDTH, LAND_WIDTH_MASK, LAND_HEIGHT_MASK } = landState
  let t = 0
  for (let yy = y0; yy < y0 + h; yy++) {
    if ((yy & LAND_HEIGHT_MASK) !== 0) continue
    for (let xx = x0; xx < x0 + w; xx++) {
      if ((xx & LAND_WIDTH_MASK) === 0 && Land[yy * LAND_WIDTH + xx] !== 0) t++
    }
  }
  return t
}

// Same globals as the game generation (render/templateMap.ts); only template maps exist so far.
export function genPreview(map: MapSettings): Uint8Array {
  SetRandomSeed(map.seed, false)
  landState.cMapGen = map.mapgen
  landState.cTemplateFilter = map.templateFilter
  landState.cFeatureSize = map.featureSize
  landState.WorldEdge = TWorldEdge.weNone
  GenTemplated(EdgeTemplates[SelectTemplate()] as (typeof EdgeTemplates)[number])
  return previewAlpha()
}

// Draws the coverage in the menu color over a transparent background.
export function drawPreview(canvas: HTMLCanvasElement, alpha: Uint8Array): void {
  const ctx = canvas.getContext("2d")
  if (!ctx) return
  const img = ctx.createImageData(PREVIEW_W, PREVIEW_H)
  const px = new Uint32Array(img.data.buffer)
  for (let i = 0; i < alpha.length; i++) px[i] = ((alpha[i] ?? 0) << 24) | 0x00_00_cc_ff // RGBA bytes ff,cc,00,a
  ctx.putImageData(img, 0, 0)
}

// Port of uLand.pas GenMap/GenLandSurface: turns the generated Land mask into LandPixels.
import {
  cBorderWidth,
  gfBorder,
  gfBottomBorder,
  gfDisableGirders,
  gfShoppaBorder,
  lfBasic,
  lfIndestructible,
} from "../consts.ts"
import { TMapGen, TWorldEdge } from "../types.ts"
import { GenTemplated, SelectTemplate } from "./genTemplated.ts"
import { setLandBackSurface } from "./graphics.ts"
import { InitWorldEdges, landState } from "./land.ts"
import { EdgeTemplates, type TEdgeTemplate } from "./templates.ts"

// RGBA image in LandPixels byte order (bytes R,G,B,A), as decoded from theme PNGs.
export interface TRgbaImage {
  width: number
  height: number
  pixels: Uint32Array
}

export interface TThemeImages {
  LandTex: TRgbaImage
  LandBackTex?: TRgbaImage
  Border?: TRgbaImage
}

const AMask = 0xff_00_00_00
const RMask = 0x00_00_00_ff
const GMask = 0x00_00_ff_00
const black = AMask
const yellow = AMask | RMask | GMask

// uLand.pas:50 copies 1xN strips of Border.png along the top/bottom of every land span
const hasLand = (x: number, y: number, mask: number): boolean =>
  ((landState.Land[y * landState.LAND_WIDTH + x] as number) & mask) !== 0

// bottom of the land span at or above yd, minus one (uLand.pas:65-74)
function spanBottom(x: number, yd: number, mask: number): number {
  const h = landState.LAND_HEIGHT
  while (yd > 0 && !hasLand(x, yd, mask)) yd--
  while (yd < h && hasLand(x, yd, mask)) yd++
  return yd - 1
}

// top of the land span that ends at yd (uLand.pas:75-78)
function spanTop(x: number, yd: number, mask: number): number {
  let yu = yd
  while (yu > 0 && hasLand(x, yu, mask)) yu--
  while (yu < yd && !hasLand(x, yu, mask)) yu++
  return yu
}

function DrawBorderFromImage(Surface: Uint32Array, border: TRgbaImage, targetMask: number): void {
  const s = landState
  const { LAND_WIDTH, LAND_HEIGHT } = s
  const bw = border.width
  const bp = border.pixels
  const strip = (x: number, srcY: number, dstY: number, h: number): void => {
    for (let i = 0; i < h; i++) {
      Surface[(dstY + i) * LAND_WIDTH + x] = bp[
        ((srcY + i) % border.height) * bw + (x % bw)
      ] as number
    }
  }
  for (let x = 0; x < LAND_WIDTH; x++) {
    let yd = LAND_HEIGHT - 1
    do {
      yd = spanBottom(x, yd, targetMask)
      const yu = spanTop(x, yd, targetMask)
      if (yd < LAND_HEIGHT - 1 && yd - yu >= 16) strip(x, 16, yd - 15, 16)
      if (yu > 0) strip(x, 0, yu, Math.min(16, yd - yu + 1))
      yd = yu - 1
    } while (yd >= 0)
  }
}

// uLand.pas:167 tiles LandTex over the whole surface (the Pascal row-doubling memcpy is equivalent)
function ColorizeLandFast(Surface: Uint32Array, theme: TThemeImages): void {
  const s = landState
  const tex = theme.LandTex
  for (let y = 0; y < s.LAND_HEIGHT; y++) {
    const row = (y % tex.height) * tex.width
    for (let x = 0; x < s.LAND_WIDTH; x++) {
      Surface[y * s.LAND_WIDTH + x] = tex.pixels[row + (x % tex.width)] as number
    }
  }
  setLandBackSurface(theme.LandBackTex ?? null)
}

// uLand.pas:395
function LandSurface2LandPixels(Surface: Uint32Array): void {
  const s = landState
  const { Land, LandPixels, LAND_WIDTH, LAND_HEIGHT } = s
  for (let y = 0; y < LAND_HEIGHT; y++) {
    for (let x = 0; x < LAND_WIDTH; x++) {
      const idx = y * LAND_WIDTH + x
      if (Land[idx] !== 0) LandPixels[idx] = Surface[idx] as number
    }
  }
}

// uLand.pas:422
// uLand.pas:91 one shoppa pass; `at(o, i)` maps (outer, inner) loop indices to a Land index.
// s (start of the current land run) carries over between lines like in Pascal.
function shoppaPass(outerN: number, innerN: number, at: (o: number, i: number) => number): void {
  const { Land, LandPixels } = landState
  const paint = (o: number, i: number): void => {
    LandPixels[at(o, i)] = ((o + i) & 16) === 0 ? black : yellow
  }
  const step = (o: number, i: number, s: number): number => {
    if (Land[at(o, i)] !== 0) {
      const ns = Math.min(s, i)
      if (ns + 8 > i) paint(o, i)
      return ns
    }
    if (s >= i) return s
    for (let k = Math.max(s, i - 8); k <= i - 1; k++) paint(o, k)
    return innerN
  }
  let s = innerN
  for (let o = 0; o < outerN; o++) for (let i = 0; i < innerN; i++) s = step(o, i, s)
}

// uLand.pas:91 shoppa border: 8 px black/yellow stripes along every land edge, vertical then horizontal
function DrawShoppaBorder(): void {
  const { LAND_WIDTH: w, LAND_HEIGHT: h } = landState
  shoppaPass(w, h, (x, y) => y * w + x)
  shoppaPass(h, w, (y, x) => y * w + x)
}

// uLand.pas:442 half-transparent rim around a basic land pixel (row = y*LAND_WIDTH).
// Pascal parenthesizes the first term as `(left and below) or above` (and binds tighter than or): kept.
function isEdge1(Land: Uint16Array, row: number, up: number, down: number, x: number): boolean {
  const b = lfBasic
  return (
    (Land[row + x - 1] === b && Land[down + x] === b) ||
    Land[up + x] === b ||
    (Land[row + x + 1] === b && (Land[up + x] === b || Land[down + x] === b))
  )
}

// uLand.pas:443 quarter-transparent corner pixel
function isEdge2(
  Land: Uint16Array,
  row: number,
  up: number,
  down: number,
  up2: number,
  down2: number,
  x: number,
): boolean {
  const b = lfBasic
  return (
    (Land[row + x - 1] === b && Land[up + x - 1] === b && Land[up2 + x] === b) ||
    (Land[row + x - 1] === b && Land[down + x - 1] === b && Land[down2 + x] === b) ||
    (Land[row + x + 1] === b && Land[up + x + 1] === b && Land[up2 + x] === b) ||
    (Land[row + x + 1] === b && Land[down + x + 1] === b && Land[down2 + x] === b) ||
    (Land[down + x] === b && Land[down + x + 1] === b && Land[row + x + 2] === b) ||
    (Land[up + x] === b && Land[up + x + 1] === b && Land[row + x + 2] === b) ||
    (Land[down + x] === b && Land[down + x - 1] === b && Land[row + x - 2] === b) ||
    (Land[up + x] === b && Land[up + x - 1] === b && Land[row + x - 2] === b)
  )
}

const order1 = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const
const order2 = [
  [-1, 0],
  [1, 0],
  [0, 1],
  [0, -1],
] as const

// uLand.pas:422
export function GenLandSurface(theme: TThemeImages): void {
  const s = landState
  const { Land, LandPixels, LAND_WIDTH, LAND_HEIGHT, leftX, rightX, topY } = s
  const Surface = new Uint32Array(LAND_WIDTH * LAND_HEIGHT)

  ColorizeLandFast(Surface, theme)
  if ((s.GameFlags & gfShoppaBorder) === 0 && theme.Border)
    DrawBorderFromImage(Surface, theme.Border, lfBasic)
  // shortcut: AddOnLandObjects (theme objects, girders) is Phase 3b
  LandSurface2LandPixels(Surface)
  if ((s.GameFlags & gfShoppaBorder) !== 0) DrawShoppaBorder()

  // copies the first basic neighbour with alpha, then marks the pixel as object (uLand.pas:440)
  const rim = (
    x: number,
    y: number,
    alpha: number,
    order: readonly (readonly [number, number])[],
  ): void => {
    let v = 0
    for (const [dx, dy] of order) {
      const idx = (y + dy) * LAND_WIDTH + x + dx
      if (Land[idx] === lfBasic && ((LandPixels[idx] as number) & AMask) !== 0) {
        v = LandPixels[idx] as number
        break
      }
    }
    if ((v & AMask) >>> 24 > 10) LandPixels[y * LAND_WIDTH + x] = (v & ~AMask) | (alpha << 24)
    Land[y * LAND_WIDTH + x] = 0x20_00 // lfObject
  }
  for (let y = topY + 2; y <= LAND_HEIGHT - 3; y++) {
    const row = y * LAND_WIDTH
    const up = row - LAND_WIDTH
    const down = row + LAND_WIDTH
    for (let x = leftX + 2; x <= rightX - 2; x++) {
      if ((Land[row + x] as number) !== 0) continue
      if (isEdge1(Land, row, up, down, x)) rim(x, y, 128, order1)
      else if (isEdge2(Land, row, up, down, up - LAND_WIDTH, down + LAND_WIDTH, x))
        rim(x, y, 64, order2)
    }
  }
}

// uLand.pas:752
function DrawBottomBorder(): void {
  const s = landState
  const { Land, LandPixels, LAND_WIDTH, leftX, rightX } = s
  for (let w = 0; w < 24; w++) {
    for (let x = leftX; x <= rightX; x++) {
      const y = s.cWaterLine - 1 - w
      Land[y * LAND_WIDTH + x] = lfIndestructible
      LandPixels[y * LAND_WIDTH + x] = (x + y) % 32 < 16 ? black : yellow
    }
  }
}

// uLand.pas:811 check for land near top
function detectBorder(): void {
  const s = landState
  if ((s.GameFlags & gfBorder) !== 0) {
    s.hasBorder = true
    return
  }
  let c = 0
  for (let y = s.topY; y <= s.topY + 5; y++) {
    for (let x = s.leftX; x <= s.rightX; x++) {
      if (s.Land[y * s.LAND_WIDTH + x] === 0) continue
      c++
      if (c > s.LAND_WIDTH / 2) {
        s.hasBorder = true
        return
      }
    }
  }
}

const fillIndestructible = (x0: number, x1: number, y0: number, y1: number): void => {
  const { Land, LAND_WIDTH } = landState
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) Land[y * LAND_WIDTH + x] = lfIndestructible
  }
}

// uLand.pas:830 make land beyond the border indestructible
function makeOutsideIndestructible(): void {
  const s = landState
  const { LAND_WIDTH, LAND_HEIGHT, topY, leftX, rightX } = s
  if (s.WorldEdge === TWorldEdge.weNone) {
    fillIndestructible(0, LAND_WIDTH - 1, 0, topY - 1)
    fillIndestructible(0, leftX - 1, 0, LAND_HEIGHT - 1)
    fillIndestructible(rightX + 1, LAND_WIDTH - 1, 0, LAND_HEIGHT - 1)
  } else if (topY > 0) {
    fillIndestructible(0, LAND_WIDTH - 1, 0, topY - 1)
  }
}

// uLand.pas:848
function paintSideBorders(w: number): void {
  const s = landState
  const { Land, LandPixels, LAND_WIDTH, LAND_HEIGHT, topY, leftX, rightX } = s
  for (let y = topY; y < LAND_HEIGHT; y++) {
    Land[y * LAND_WIDTH + leftX + w] = lfIndestructible
    Land[y * LAND_WIDTH + rightX - w] = lfIndestructible
    LandPixels[y * LAND_WIDTH + leftX + w] = (y + leftX + w) % 32 < 16 ? black : yellow
    LandPixels[y * LAND_WIDTH + rightX - w] = (y + rightX - w) % 32 < 16 ? black : yellow
  }
}

// uLand.pas:858
function paintTopBorder(w: number): void {
  const s = landState
  const { Land, LandPixels, LAND_WIDTH, topY, leftX, rightX } = s
  for (let x = leftX; x <= rightX; x++) {
    Land[(topY + w) * LAND_WIDTH + x] = lfIndestructible
    LandPixels[(topY + w) * LAND_WIDTH + x] = (topY + x + w) % 32 < 16 ? black : yellow
  }
}

// uLand.pas:846 black and yellow stripes on the left/right/top border
function paintBorderStripes(): void {
  const s = landState
  for (let w = 0; w < cBorderWidth; w++) {
    if (s.WorldEdge !== TWorldEdge.weBounce && s.WorldEdge !== TWorldEdge.weWrap)
      paintSideBorders(w)
    paintTopBorder(w)
  }
}

// uLand.pas:772
export function GenMap(theme: TThemeImages): void {
  const s = landState
  s.hasBorder = false
  // Pascal starts each game in a fresh process; here buffers of the same size get reused
  s.LandPixels.fill(0)

  // LoadThemeConfig (theme objects) is Phase 3b
  if (s.cMapGen !== TMapGen.mgRandom) {
    throw new Error(`GenMap: cMapGen ${s.cMapGen} not ported yet (Phase 3b)`)
  }
  GenTemplated(EdgeTemplates[SelectTemplate()] as TEdgeTemplate)
  GenLandSurface(theme)

  detectBorder()

  if (s.hasBorder) {
    makeOutsideIndestructible()
    paintBorderStripes()
  }

  if ((s.GameFlags & gfBottomBorder) !== 0) DrawBottomBorder()

  if ((s.GameFlags & gfDisableGirders) !== 0) s.hasGirders = false

  // shortcut: AddObjects (uLandObjects) and PrettifyLandAlpha are Phase 3b / cosmetic
  // adjust world edges for borderless maps
  if (s.WorldEdge !== TWorldEdge.weNone && !s.hasBorder) InitWorldEdges()
}

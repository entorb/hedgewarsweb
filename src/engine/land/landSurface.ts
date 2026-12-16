// Port of uLand.GenLandSurface and helpers: textures the generated Land mask into LandPixels.
import { gfShoppaBorder, lfBasic, lfLandMask, lfObject, rqBlurryLand } from "../consts.ts"
import { setLandBackSurface } from "./graphics.ts"
import { landState, pixelIndex } from "./land.ts"
import { AddOnLandObjects } from "./objects.ts"
import { AMask, copyToXYFromRect, type TRgbaImage } from "./surface.ts"
import type { TThemeData } from "./theme.ts"

export const black = AMask
export const yellow = (AMask | 0xff | 0xff_00) >>> 0

// uLand.pas:50 copies 1xN strips of Border.png along the top/bottom of every land span
const hasLand = (x: number, y: number, mask: number): boolean =>
  ((landState.Land[y * landState.LAND_WIDTH + x] as number) & mask) !== 0

// bottom of the land span at or above yd, minus one (uLand.pas:65-74)
function spanBottom(x: number, yStart: number, mask: number): number {
  const h = landState.LAND_HEIGHT
  let yd = yStart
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

function DrawBorderFromImage(Surface: TRgbaImage, border: TRgbaImage, targetMask: number): void {
  const { LAND_WIDTH, LAND_HEIGHT } = landState
  const strip = (x: number, srcY: number, destY: number, srcH: number): void =>
    copyToXYFromRect(border, Surface, {
      srcX: x % border.width,
      srcY,
      srcW: 1,
      srcH,
      destX: x,
      destY,
    })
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
function ColorizeLandFast(Surface: Uint32Array, theme: TThemeData): void {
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
  const half = (s.cReducedQuality & rqBlurryLand) !== 0
  for (let y = 0; y < LAND_HEIGHT; y++) {
    const prow = half ? (y >> 1) * (LAND_WIDTH >> 1) : y * LAND_WIDTH
    for (let x = 0; x < LAND_WIDTH; x++) {
      const idx = y * LAND_WIDTH + x
      if (Land[idx] !== 0) LandPixels[prow + (half ? x >> 1 : x)] = Surface[idx] as number
    }
  }
}

// uLand.pas:422
// uLand.pas:91 one shoppa pass; `at(o, i)` maps (outer, inner) loop indices to a Land index.
// s (start of the current land run) carries over between lines like in Pascal.
function shoppaPass(outerN: number, innerN: number, at: (o: number, i: number) => number): void {
  const { Land, LandPixels } = landState
  const paint = (o: number, i: number): void => {
    const li = at(o, i)
    LandPixels[pixelIndex(li % landState.LAND_WIDTH, Math.trunc(li / landState.LAND_WIDTH))] =
      ((o + i) & 16) === 0 ? black : yellow
  }
  const step = (o: number, i: number, start: number): number => {
    if (Land[at(o, i)] !== 0) {
      const ns = Math.min(start, i)
      if (ns + 8 > i) paint(o, i)
      return ns
    }
    if (start >= i) return start
    for (let k = Math.max(start, i - 8); k <= i - 1; k++) paint(o, k)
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

// uLand.pas:422 maskOnly: image map with only mask.png, all land gets textured and bordered
export function GenLandSurface(theme: TThemeData, maskOnly = false): void {
  const s = landState
  const { LAND_WIDTH, LAND_HEIGHT } = s
  const Surface: TRgbaImage = {
    width: LAND_WIDTH,
    height: LAND_HEIGHT,
    pixels: new Uint32Array(LAND_WIDTH * LAND_HEIGHT),
  }

  ColorizeLandFast(Surface.pixels, theme)
  // Border.png is ifCritical in Pascal; optional here so tests can skip it
  if ((s.GameFlags & gfShoppaBorder) === 0 && theme.Border)
    DrawBorderFromImage(Surface, theme.Border, maskOnly ? lfLandMask : lfBasic)
  AddOnLandObjects(Surface)
  LandSurface2LandPixels(Surface.pixels)
  if ((s.GameFlags & gfShoppaBorder) !== 0) DrawShoppaBorder()
  addRim()
}

// uLand.pas:440 first basic neighbour with alpha, 0 if none
function rimColor(px: number, order: readonly (readonly [number, number])[]): number {
  const { Land, LandPixels, LAND_WIDTH } = landState
  for (const [dx, dy] of order) {
    const idx = px + dy * LAND_WIDTH + dx
    if (Land[idx] === lfBasic && ((LandPixels[idx] as number) & AMask) !== 0)
      return LandPixels[idx] as number
  }
  return 0
}

// uLand.pas:440 copies the neighbour color with the rim alpha, then marks the pixel as object
function rim(px: number, alpha: number, order: readonly (readonly [number, number])[]): void {
  const { Land, LandPixels } = landState
  if ((landState.cReducedQuality & rqBlurryLand) === 0) {
    // copy the neighbour color (if any), then override the alpha only above 10
    const v = rimColor(px, order)
    if (v !== 0) LandPixels[px] = v
    const c = LandPixels[px] as number
    if (c >>> 24 > 10) LandPixels[px] = ((c & ~AMask) | (alpha << 24)) >>> 0
  }
  Land[px] = lfObject
}

// uLand.pas:440-497 half-transparent rim; LandPixels only at full resolution
function addRim(): void {
  const { Land, LAND_WIDTH, LAND_HEIGHT, leftX, rightX, topY } = landState
  for (let y = topY + 2; y <= LAND_HEIGHT - 3; y++) {
    const row = y * LAND_WIDTH
    const up = row - LAND_WIDTH
    const down = row + LAND_WIDTH
    for (let x = leftX + 2; x <= rightX - 2; x++) {
      if ((Land[row + x] as number) !== 0) continue
      if (isEdge1(Land, row, up, down, x)) rim(row + x, 128, order1)
      else if (isEdge2(Land, row, up, down, up - LAND_WIDTH, down + LAND_WIDTH, x))
        rim(row + x, 64, order2)
    }
  }
}

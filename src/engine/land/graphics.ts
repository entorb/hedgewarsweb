// Port of uLandGraphics.pas (explosion/line drawing subset used by land generation).
import {
  lfAllObjMask,
  lfBasic,
  lfCurHogCrate,
  lfDamaged,
  lfHHMask,
  lfIce,
  lfIndestructible,
  lfNotCurHogCrate,
  lfNotHHObjMask,
  lfNotHHObjShift,
  lfNotHHObjSize,
  lfObject,
  rqBlurryLand,
} from "../consts.ts"
import { hwAdd, type hwFloat, hwMulI, hwRound, hwSub, int2hwFloat } from "../fixed.ts"
import { TWorldEdge } from "../types.ts"
import { DrawPixelIce } from "./ice.ts"
import { landState, pixelIndex } from "./land.ts"

export interface LandRect {
  x: number
  y: number
  w: number
  h: number
}

// uLandGraphics.pas:26 fillType
export const fillType = {
  nullPixel: 0,
  backgroundPixel: 1,
  ebcPixel: 2,
  icePixel: 3,
  addNotHHObj: 4,
  removeNotHHObj: 5,
  addHH: 6,
  removeHH: 7,
  setCurrentHog: 8,
  removeCurrentHog: 9,
} as const
export type fillType = (typeof fillType)[keyof typeof fillType]

// uLandGraphics.pas:181 gear collision cases of FillLandCircleLineFT (Land mask only)
function gearFillValue(v: number, fill: fillType): number {
  switch (fill) {
    case fillType.addNotHHObj:
      if ((v & lfNotHHObjMask) >> lfNotHHObjShift < lfNotHHObjSize) {
        return (
          (v & ~lfNotHHObjMask) |
          ((((v & lfNotHHObjMask) >> lfNotHHObjShift) + 1) << lfNotHHObjShift)
        )
      }
      return v
    case fillType.removeNotHHObj:
      if ((v & lfNotHHObjMask) !== 0) {
        return (
          (v & ~lfNotHHObjMask) |
          ((((v & lfNotHHObjMask) >> lfNotHHObjShift) - 1) << lfNotHHObjShift)
        )
      }
      return v
    case fillType.addHH:
      return (v & lfHHMask) < lfHHMask ? v + 1 : v
    case fillType.removeHH:
      return (v & lfHHMask) > 0 ? v - 1 : v
    case fillType.setCurrentHog:
      return v | lfCurHogCrate
    case fillType.removeCurrentHog:
      return v & lfNotCurHogCrate
    default:
      return v
  }
}

// uVariables.pas:2839 (RGBA bytes R,G,B,A); R/G/B default to decimal 80 while the color is $80
// (Pascal quirk), theme.cfg `border` sets all of them (uLandObjects.pas:820)
let ExplosionBorderColorR = 80
let ExplosionBorderColorG = 80
let ExplosionBorderColorB = 80
export let ExplosionBorderColor = 0xff_80_80_80 // NOSONAR
let ExplosionBorderColorNoA = ExplosionBorderColor & 0xff_ff_ff // NOSONAR unsigned color, no wrap

// null = uVariables defaults, else theme.cfg `border = r, g, b`
export function setExplosionBorderColor(c: { r: number; g: number; b: number } | null): void {
  ExplosionBorderColorR = c?.r ?? 80
  ExplosionBorderColorG = c?.g ?? 80
  ExplosionBorderColorB = c?.b ?? 80
  ExplosionBorderColorNoA = c ? c.r | (c.g << 8) | (c.b << 16) : 0x80_80_80
  ExplosionBorderColor = (ExplosionBorderColorNoA | 0xff_00_00_00) >>> 0
}

// LandBackSurface: theme LandBackTex, tiled behind explosion holes (uLandGraphics.pas:1316).
let LandBackSurface: { width: number; height: number; pixels: Uint32Array } | null = null

export function setLandBackSurface(surface: typeof LandBackSurface): void {
  LandBackSurface = surface
}

// uLandGraphics.pas:1316
function LandBackPixel(x: number, y: number): number {
  if (LandBackSurface === null) return 0
  const { width, height, pixels } = LandBackSurface
  return pixels[width * (y % height) + (x % width)] as number
}

// uLandGraphics.pas:76 (px: LandPixels index, half res with rqBlurryLand)
function drawPixelBG(landX: number, landY: number, px: number): number {
  const s = landState
  const { Land, LandPixels, LAND_WIDTH } = s
  const idx = landY * LAND_WIDTH + landX
  const land = Land[idx] as number
  if ((land & lfIndestructible) !== 0) return 0
  if ((land & lfBasic) !== 0 && (LandPixels[px] as number) >>> 24 === 255 && !s.disableLandBack) {
    LandPixels[px] = LandBackPixel(landX, landY)
    return 1
  }
  if ((land & lfObject) !== 0 || (LandPixels[px] as number) >>> 24 < 255) {
    LandPixels[px] = ExplosionBorderColorNoA
  }
  return 0
}

// uLandGraphics.pas:91
function drawPixelEBC(landX: number, landY: number, px: number): void {
  const s = landState
  const { Land, LandPixels, LAND_WIDTH } = s
  const idx = landY * LAND_WIDTH + landX
  const land = Land[idx] as number
  if ((land & lfIndestructible) !== 0) return
  if ((land & lfBasic) === 0 && (land & lfObject) === 0) return
  LandPixels[px] = ExplosionBorderColor
  Land[idx] = (land | lfDamaged) & ~lfIce
  s.LandDirty[(landY >> 5) * (s.LAND_WIDTH >> 5) + (landX >> 5)] = 1
}

// uLandGraphics.pas:60 calculatePixelsCoordinates + DrawPixelIce
function icePixel(x: number, y: number): void {
  const half = (landState.cReducedQuality & rqBlurryLand) === 0 ? 0 : 1
  DrawPixelIce(x, y, x >> half, y >> half)
}

// uLandGraphics.pas:181
function FillLandCircleLineFT(y: number, fromPix: number, toPix: number, fill: fillType): number {
  const s = landState
  const { Land, LandPixels, LAND_WIDTH } = s
  let count = 0
  for (let i = fromPix; i <= toPix; i++) {
    switch (fill) {
      case fillType.backgroundPixel:
        count += drawPixelBG(i, y, pixelIndex(i, y))
        break
      case fillType.ebcPixel:
        drawPixelEBC(i, y, pixelIndex(i, y))
        break
      case fillType.icePixel:
        icePixel(i, y)
        break
      case fillType.nullPixel:
        if (
          ((Land[y * LAND_WIDTH + i] as number) & lfIndestructible) === 0 &&
          (!s.disableLandBack || (Land[y * LAND_WIDTH + i] as number) > 255)
        ) {
          LandPixels[pixelIndex(i, y)] = ExplosionBorderColorNoA
        }
        break
      default:
        Land[y * LAND_WIDTH + i] = gearFillValue(Land[y * LAND_WIDTH + i] as number, fill)
    }
  }
  return count
}

// uLandGraphics.pas:251
function FillLandCircleSegmentFT(
  x: number,
  y: number,
  dx: number,
  dy: number,
  fill: fillType,
): number {
  const s = landState
  let count = 0
  const w = s.LAND_WIDTH - 1
  if (((y + dy) & s.LAND_HEIGHT_MASK) === 0) {
    count += FillLandCircleLineFT(y + dy, Math.max(x - dx, 0), Math.min(x + dx, w), fill)
  }
  if (((y - dy) & s.LAND_HEIGHT_MASK) === 0) {
    count += FillLandCircleLineFT(y - dy, Math.max(x - dx, 0), Math.min(x + dx, w), fill)
  }
  if (((y + dx) & s.LAND_HEIGHT_MASK) === 0) {
    count += FillLandCircleLineFT(y + dx, Math.max(x - dy, 0), Math.min(x + dy, w), fill)
  }
  if (((y - dx) & s.LAND_HEIGHT_MASK) === 0) {
    count += FillLandCircleLineFT(y - dx, Math.max(x - dy, 0), Math.min(x + dy, w), fill)
  }
  return count
}

// uLandGraphics.pas:264
export function FillRoundInLandFT(X: number, Y: number, Radius: number, fill: fillType): number {
  let dx = 0
  let dy = Radius
  let d = 3 - 2 * Radius
  let count = 0
  while (dx < dy) {
    count += FillLandCircleSegmentFT(X, Y, dx, dy, fill)
    if (d < 0) d += 4 * dx + 6
    else {
      d += 4 * (dx - dy) + 10
      dy--
    }
    dx++
  }
  if (dx === dy) count += FillLandCircleSegmentFT(X, Y, dx, dy, fill)
  return count
}

// uLandGraphics.pas:319
function FillCircleLines(x: number, y: number, dx: number, dy: number, Value: number): number {
  const s = landState
  const { Land, LAND_WIDTH } = s
  let count = 0
  const row = (yy: number, lo: number, hi: number): void => {
    for (let i = Math.max(lo, 0); i <= Math.min(hi, LAND_WIDTH - 1); i++) {
      const idx = yy * LAND_WIDTH + i
      if (((Land[idx] as number) & lfIndestructible) !== 0) continue
      if (Land[idx] !== Value) count++
      Land[idx] = Value
    }
  }
  if (((y + dy) & s.LAND_HEIGHT_MASK) === 0) row(y + dy, x - dx, x + dx)
  if (((y - dy) & s.LAND_HEIGHT_MASK) === 0) row(y - dy, x - dx, x + dx)
  if (((y + dx) & s.LAND_HEIGHT_MASK) === 0) row(y + dx, x - dy, x + dy)
  if (((y - dx) & s.LAND_HEIGHT_MASK) === 0) row(y - dx, x - dy, x + dy)
  return count
}

// uLandGraphics.pas:354
export function FillRoundInLand(X: number, Y: number, Radius: number, Value: number): number {
  let dx = 0
  let dy = Radius
  let d = 3 - 2 * Radius
  let count = 0
  while (dx < dy) {
    count += FillCircleLines(X, Y, dx, dy, Value)
    if (d < 0) d += 4 * dx + 6
    else {
      d += 4 * (dx - dy) + 10
      dy--
    }
    dx++
  }
  if (dx === dy) count += FillCircleLines(X, Y, dx, dy, Value)
  return count
}

// uLandGraphics.pas:457 Returns the Pascal result (count of background pixels drawn) and the
// changed rect for LandView.markDirty (Pascal: UpdateLandTexture).
export function DrawExplosion(X: number, Y: number, Radius: number): LandRect & { count: number } {
  const count = FillRoundInLandFT(X, Y, Radius, fillType.backgroundPixel)
  if (Radius > 20) FillRoundInLandFT(X, Y, Radius - 15, fillType.nullPixel)
  FillRoundInLand(X, Y, Radius, 0)
  FillRoundInLandFT(X, Y, Radius + 4, fillType.ebcPixel)
  const tx = Math.max(X - Radius - 5, 0)
  const ty = Math.max(Y - Radius - 5, 0)
  return {
    count,
    x: tx,
    y: ty,
    w: Math.min(X + Radius + 5, landState.LAND_WIDTH) - tx,
    h: Math.min(Y + Radius + 5, landState.LAND_HEIGHT) - ty,
  }
}

type HRange = { Left: number; Right: number }

// uLandGraphics.pas:473 first loop: punch the background into one strip
function hLineBackground(a: HRange, y: number, Radius: number): void {
  const s = landState
  const { Land, LandPixels, LAND_WIDTH } = s
  for (let ty = Math.max(y - Radius, 0); ty <= Math.min(y + Radius, s.topY); ty++) {
    for (
      let tx = Math.max(s.leftX, a.Left - Radius);
      tx <= Math.min(s.rightX, a.Right + Radius);
      tx++
    ) {
      const land = Land[ty * LAND_WIDTH + tx] as number
      if ((land & lfIndestructible) !== 0) continue
      const px = pixelIndex(tx, ty)
      const alpha = (LandPixels[px] as number) >>> 24
      if ((land & lfBasic) !== 0 && alpha === 255 && !s.disableLandBack) {
        LandPixels[px] = LandBackPixel(tx, ty)
      } else if ((land & lfObject) !== 0 || alpha < 255) {
        LandPixels[px] = (LandPixels[px] as number) & 0xff_ff_ff
      }
    }
  }
}

// uLandGraphics.pas:473 second loop: border color around one strip
function hLineBorder(a: HRange, y: number, Radius: number): void {
  const s = landState
  for (let ty = Math.max(y - Radius, 0); ty <= Math.min(y + Radius, s.topY); ty++) {
    for (
      let tx = Math.max(s.leftX, a.Left - Radius);
      tx <= Math.min(s.rightX, a.Right + Radius);
      tx++
    ) {
      // unlike drawPixelEBC, Pascal does not skip lfIndestructible here
      const idx = ty * s.LAND_WIDTH + tx
      const land = s.Land[idx] as number
      if ((land & (lfBasic | lfObject)) === 0) continue
      s.LandPixels[pixelIndex(tx, ty)] = ExplosionBorderColor
      s.Land[idx] = (land | lfDamaged) & ~lfIce
      s.LandDirty[(ty >> 5) * (s.LAND_WIDTH >> 5) + (tx >> 5)] = 1
    }
  }
}

// uLandGraphics.pas:473 hammer dust strips (no land change, only background/border pixels).
// Returns the touched rect for LandView.markDirty (Pascal: UpdateLandTexture on the whole land).
export function DrawHLinesExplosions(
  ar: HRange[],
  Radius: number,
  y: number,
  dY: number,
  Count: number,
): LandRect {
  const s = landState
  const strips = ar.slice(0, Count)
  strips.forEach((a, i) => {
    hLineBackground(a, y + i * dY, Radius)
  })
  const R = Radius + 4
  strips.forEach((a, i) => {
    hLineBorder(a, y + i * dY, R)
  })
  // rows above topY only (Pascal quirk: Min(y + Radius, TopY)), columns of the strips
  const x0 = Math.max(s.leftX, Math.min(...strips.map((a) => a.Left)) - R)
  const x1 = Math.min(s.rightX, Math.max(...strips.map((a) => a.Right)) + R)
  return { x: x0, y: 0, w: Math.max(0, x1 - x0 + 1), h: Math.min(s.topY + 1, s.LAND_HEIGHT) }
}

// uLandGraphics.pas:377
export function ChangeRoundInLand(
  X: number,
  Y: number,
  Radius: number,
  doSet: boolean,
  isCurrent: boolean,
  isHH: boolean,
): void {
  let fill: fillType
  if (isCurrent) fill = doSet ? fillType.setCurrentHog : fillType.removeCurrentHog
  else if (isHH) fill = doSet ? fillType.addHH : fillType.removeHH
  else fill = doSet ? fillType.addNotHHObj : fillType.removeNotHHObj
  FillRoundInLandFT(X, Y, Radius, fill)
}

// uLandGraphics.pas:1329
export function DrawLine(X1: number, Y1: number, X2: number, Y2: number, Color: number): void {
  const s = landState
  const { Land, LAND_WIDTH } = s
  let dX = X2 - X1
  let dY = Y2 - Y1
  let sX: number
  let sY: number
  if (dX > 0) sX = 1
  else if (dX < 0) {
    sX = -1
    dX = -dX
  } else sX = dX
  if (dY > 0) sY = 1
  else if (dY < 0) {
    sY = -1
    dY = -dY
  } else sY = dY
  const d = Math.max(dX, dY)
  let x = X1
  let y = Y1
  let eX = 0
  let eY = 0
  for (let i = 0; i <= d; i++) {
    eX += dX
    eY += dY
    if (eX > d) {
      eX -= d
      x += sX
    }
    if (eY > d) {
      eY -= d
      y += sY
    }
    if ((x & s.LAND_WIDTH_MASK) === 0 && (y & s.LAND_HEIGHT_MASK) === 0) {
      Land[y * LAND_WIDTH + x] = Color
    }
  }
}

const AMask = 0xff_00_00_00

// uLandGraphics.pas:1013 alpha of a LandPixels neighbour (half res grid with rqBlurryLand)
function pixelNeighbour(X: number, Y: number, i: number, j: number): boolean {
  const s = landState
  if ((s.cReducedQuality & rqBlurryLand) === 0)
    return ((s.LandPixels[(Y + i) * s.LAND_WIDTH + X + j] as number) & AMask) !== 0
  const ny = (Y >> 1) + i
  const nx = (X >> 1) + j
  if ((ny & (s.LAND_HEIGHT_MASK >> 1)) !== 0 || (nx & (s.LAND_WIDTH_MASK >> 1)) !== 0) return false
  return ((s.LandPixels[ny * (s.LAND_WIDTH >> 1) + nx] as number) & AMask) !== 0
}

// uLandGraphics.pas:1013 count solid neighbours of a pixel
function despeckleNeighbours(X: number, Y: number, pixelsweep: boolean): number {
  const s = landState
  const { Land, LAND_WIDTH } = s
  let c = 0
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      const ny = Y + i
      const nx = X + j
      if ((i === 0 && j === 0) || (ny & s.LAND_HEIGHT_MASK) !== 0 || (nx & s.LAND_WIDTH_MASK) !== 0)
        continue
      if (pixelsweep ? pixelNeighbour(X, Y, i, j) : (Land[ny * LAND_WIDTH + nx] as number) > 255)
        c++
    }
  }
  return c
}

// uLandGraphics.pas:1013
function Despeckle(X: number, Y: number): boolean {
  const s = landState
  const { Land, LandPixels, LAND_WIDTH } = s
  const idx = Y * LAND_WIDTH + X
  const px = pixelIndex(X, Y)
  const v = Land[idx] as number
  const pixelsweep = v <= lfAllObjMask && ((LandPixels[px] as number) & AMask) !== 0
  if (!(((v & lfDamaged) !== 0 && (v & lfIndestructible) === 0) || pixelsweep)) return false
  if (despeckleNeighbours(X, Y, pixelsweep) >= 4) return false
  if ((v & lfBasic) !== 0 && !s.disableLandBack) {
    LandPixels[px] = LandBackPixel(X, Y)
  } else {
    LandPixels[px] = (LandPixels[px] as number) & ~AMask
  }
  if (pixelsweep) return false
  Land[idx] = 0
  return true
}

// uLandGraphics.pas:1079 a bit of AA for explosion borders (R low byte, A high byte)
function Smooth(X: number, Y: number): void {
  const s = landState
  const { Land, LandPixels, LAND_WIDTH } = s
  if (((Land[Y * LAND_WIDTH + X] as number) & lfDamaged) === 0) return
  if (Y <= s.topY + 1 || Y >= s.LAND_HEIGHT - 2 || X <= s.leftX + 1 || X >= s.rightX - 1) return
  let c = 8
  let r = 0
  let g = 0
  let b = 0
  let a = 0
  for (let nx = X - 1; nx <= X + 1; nx++) {
    for (let ny = Y - 1; ny <= Y + 1; ny++) {
      if (((Land[ny * LAND_WIDTH + nx] as number) & lfDamaged) !== 0) continue
      const p = LandPixels[ny * LAND_WIDTH + nx] as number
      r += p & 0xff
      g += (p >>> 8) & 0xff
      b += (p >>> 16) & 0xff
      a += p >>> 24
      c--
    }
  }
  if (c < 1) return
  r += c * ExplosionBorderColorR
  g += c * ExplosionBorderColorG
  b += c * ExplosionBorderColorB
  a += c * 255
  LandPixels[Y * LAND_WIDTH + X] =
    (Math.trunc(r / 8) |
      (Math.trunc(g / 8) << 8) |
      (Math.trunc(b / 8) << 16) |
      (Math.trunc(a / 8) << 24)) >>>
    0
}

// mark a neighbour tile dirty while despeckling at a tile edge; returns true if it did
function markNeighbour(
  x: number,
  y: number,
  xx: number,
  yy: number,
  tw: number,
  th: number,
): boolean {
  const d = landState.LandDirty
  const tx = x * 32
  const ty = y * 32
  let r = false
  if (yy === ty && y > 0) {
    d[(y - 1) * tw + x] = 1
    r = true
  } else if (yy === ty + 31 && y < th - 1) {
    d[(y + 1) * tw + x] = 1
    r = true
  }
  if (xx === tx && x > 0) {
    d[y * tw + x - 1] = 1
    r = true
  } else if (xx === tx + 31 && x < tw - 1) {
    d[y * tw + x + 1] = 1
    r = true
  }
  return r
}

// despeckle one dirty 32x32 tile until stable; returns [anyRemoved, recheck]
function sweepTile(x: number, y: number, tw: number, th: number): [boolean, boolean] {
  let bRes = false
  let recheck = false
  const tx = x * 32
  const ty = y * 32
  let resweep = true
  while (resweep) {
    resweep = false
    for (let yy = ty; yy <= ty + 31; yy++) {
      for (let xx = tx; xx <= tx + 31; xx++) {
        if (!Despeckle(xx, yy)) continue
        bRes = true
        resweep = true
        if (markNeighbour(x, y, xx, yy, tw, th)) recheck = true
      }
    }
  }
  return [bRes, recheck]
}

// uLandGraphics.pas:1228 returns whether land was removed and the tiles to re-upload
export function SweepDirty(): { changed: boolean; rects: LandRect[] } {
  const s = landState
  const tw = s.LAND_WIDTH >> 5
  const th = s.LAND_HEIGHT >> 5
  const d = s.LandDirty
  let bRes = false
  let recheck = true
  while (recheck) {
    recheck = false
    for (let y = 0; y < th; y++) {
      for (let x = 0; x < tw; x++) {
        if (d[y * tw + x] !== 1) continue
        const [removed, again] = sweepTile(x, y, tw, th)
        bRes ||= removed
        recheck ||= again
      }
    }
  }
  // smooth explosion borders (except if land is blurry)
  if ((s.cReducedQuality & rqBlurryLand) === 0) smoothDirtyTiles(tw * th)
  return { changed: bRes, rects: collectDirtyRects(tw, th) }
}

// uLandGraphics.pas:1228 anti-alias the borders of all dirty tiles
function smoothDirtyTiles(count: number): void {
  const d = landState.LandDirty
  const tw = landState.LAND_WIDTH >> 5
  for (let i = 0; i < count; i++) {
    if (d[i] === 0) continue
    const x = (i % tw) * 32
    const y = Math.trunc(i / tw) * 32
    for (let yy = y; yy <= y + 31; yy++) for (let xx = x; xx <= x + 31; xx++) Smooth(xx, yy)
  }
}

// uLandGraphics.pas:1228 clear the dirty flags, return the tiles to re-upload
function collectDirtyRects(tw: number, th: number): LandRect[] {
  const d = landState.LandDirty
  const rects: LandRect[] = []
  for (let i = 0; i < tw * th; i++) {
    if (d[i] === 0) continue
    d[i] = 0
    rects.push({ x: (i % tw) * 32, y: Math.trunc(i / tw) * 32, w: 32, h: 32 })
  }
  return rects
}

// uLandGraphics.pas:1219 DrawExplosionBorder: damaged-edge pixels along one tunnel edge
function drawTunnelBorder(
  X: hwFloat,
  Y: hwFloat,
  dX: hwFloat,
  dY: hwFloat,
  despeckle: boolean,
): void {
  let x = X
  let y = Y
  for (let t = 0; t < 8; t++) {
    x = hwAdd(x, dX)
    y = hwAdd(y, dY)
    const tx = hwRound(x)
    const ty = hwRound(y)
    if (!inLand(tx, ty)) continue
    const idx = ty * landState.LAND_WIDTH + tx
    const v = landState.Land[idx] as number
    if ((v & (lfBasic | lfObject)) === 0) continue
    landState.Land[idx] = (v | lfDamaged) & ~lfIce
    if (despeckle) markLandDirty(tx, ty)
    landState.LandPixels[pixelIndex(tx, ty)] = ExplosionBorderColor
  }
}

const inLand = (x: number, y: number): boolean =>
  (y & landState.LAND_HEIGHT_MASK) === 0 && (x & landState.LAND_WIDTH_MASK) === 0

function markLandDirty(x: number, y: number): void {
  landState.LandDirty[(y >> 5) * (landState.LAND_WIDTH >> 5) + (x >> 5)] = 1
}

function markStripPixel(tx: number, ty: number, damaged: boolean, despeckle: boolean): void {
  if (!inLand(tx, ty)) return
  const idx = ty * landState.LAND_WIDTH + tx
  const l = landState.Land[idx] as number
  if ((l & (lfBasic | lfObject)) === 0) return
  landState.Land[idx] = (damaged ? l | lfDamaged : l) & ~lfIce
  if (despeckle) markLandDirty(tx, ty)
  landState.LandPixels[pixelIndex(tx, ty)] = ExplosionBorderColor
}

// the two damaged-edge strips left and right of a tunnel (first/last 8 rows of DrawTunnel_real)
function drawTunnelEdgeStrips(
  start: { nx: hwFloat; ny: hwFloat },
  v: TunnelVec,
  strip: "first" | "last",
): void {
  let { nx, ny } = start
  const dX8 = hwMulI(v.dX, 8)
  const dY8 = hwMulI(v.dY, 8)
  const damaged = strip === "last" || v.despeckle
  for (let i = 0; i < 8; i++) {
    let x = hwSub(nx, dX8)
    let y = hwSub(ny, dY8)
    for (let t = -8; t <= v.ticks + 8; t++) {
      x = hwAdd(x, v.dX)
      y = hwAdd(y, v.dY)
      markStripPixel(hwRound(x), hwRound(y), damaged, v.despeckle)
    }
    nx = hwSub(nx, v.dY)
    ny = hwAdd(ny, v.dX)
  }
}

interface TunnelVec {
  dX: hwFloat
  dY: hwFloat
  ticks: number
  despeckle: boolean
}

// clears one pixel of the tunnel core
function clearTunnelPixel(tx: number, ty: number): void {
  const s = landState
  const idx = ty * s.LAND_WIDTH + tx
  const l = s.Land[idx] as number
  if ((l & lfIndestructible) !== 0) return
  const px = pixelIndex(tx, ty)
  const a = (s.LandPixels[px] as number) >>> 24
  if ((l & lfBasic) !== 0 && a === 255 && !s.disableLandBack) {
    s.LandPixels[px] = LandBackPixel(tx, ty)
  } else if ((l & lfObject) !== 0 || a < 255) {
    s.LandPixels[px] = (s.LandPixels[px] as number) & 0x00_ff_ff_ff
  }
  s.Land[idx] = 0
}

function tunnelWrap(lo: number, hi: number): "left" | "right" | null {
  const s = landState
  if (s.WorldEdge !== TWorldEdge.weWrap) return null
  if (lo < s.leftX || hi < s.leftX) return "left"
  return lo > s.rightX || hi > s.rightX ? "right" : null
}

// uLandGraphics.pas:1254 DrawTunnel_real; returns the dirty rect and the wrap direction needed
function drawTunnelReal(
  X: hwFloat,
  Y: hwFloat,
  v: TunnelVec,
  halfWidth: number,
): { rect: LandRect; wrap: "left" | "right" | null } {
  const s = landState
  const { dX, dY, ticks } = v
  const stX = hwRound(X)
  const stY = hwRound(Y)
  let nx = hwAdd(X, hwMulI(dY, halfWidth + 8))
  let ny = hwSub(Y, hwMulI(dX, halfWidth + 8))
  drawTunnelEdgeStrips({ nx, ny }, v, "first")
  nx = hwSub(nx, hwMulI(dY, 8))
  ny = hwAdd(ny, hwMulI(dX, 8))
  const dX8 = hwMulI(dX, 8)
  const dY8 = hwMulI(dY, 8)
  for (let i = -halfWidth; i <= halfWidth; i++) {
    drawTunnelBorder(hwSub(nx, dX8), hwSub(ny, dY8), dX, dY, v.despeckle)
    let x = nx
    let y = ny
    for (let t = 0; t <= ticks; t++) {
      x = hwAdd(x, dX)
      y = hwAdd(y, dY)
      const tx = hwRound(x)
      const ty = hwRound(y)
      if (inLand(tx, ty)) clearTunnelPixel(tx, ty)
    }
    drawTunnelBorder(x, y, dX, dY, v.despeckle)
    nx = hwSub(nx, dY)
    ny = hwAdd(ny, dX)
  }
  drawTunnelEdgeStrips({ nx, ny }, v, "last")
  const adx = Math.abs(hwRound(hwMulI(dX, ticks)))
  const ady = Math.abs(hwRound(hwMulI(dY, ticks)))
  // wrap decision keeps the Pascal bounds (it draws a second tunnel, so it is synced)
  const wrap = tunnelWrap(stX - halfWidth * 2 - 4 - adx, stX + halfWidth * 2 + 4 + adx)
  // dirty rect (render only) covers every write: halfWidth + 8 sideways, 16 back, 8 ahead of ticks
  const pad = Math.max(halfWidth * 2 + 4, halfWidth + 17)
  const tx = Math.max(stX - pad - adx, 0)
  const ty = Math.max(stY - pad - ady, 0)
  const ddx = Math.min(stX + pad + adx + 1, s.LAND_WIDTH) - tx
  const ddy = Math.min(stY + pad + ady + 1, s.LAND_HEIGHT) - ty
  return { rect: { x: tx, y: ty, w: ddx, h: ddy }, wrap }
}

// uLandGraphics.pas:1312
export const CheckLandValue = (X: number, Y: number, LandFlag: number): boolean =>
  (X & landState.LAND_WIDTH_MASK) !== 0 ||
  (Y & landState.LAND_HEIGHT_MASK) !== 0 ||
  ((landState.Land[Y * landState.LAND_WIDTH + X] as number) & LandFlag) === 0

// uLandGraphics.pas:1340 DrawTunnel (bullet tunnel through land); returns the changed rects
export function DrawTunnel(
  X: hwFloat,
  Y: hwFloat,
  dX: hwFloat,
  dY: hwFloat,
  ticks: number,
  HalfWidth: number,
): LandRect[] {
  const v: TunnelVec = { dX, dY, ticks, despeckle: HalfWidth > 1 }
  const first = drawTunnelReal(X, Y, v, HalfWidth)
  const rects = [first.rect]
  if (first.wrap !== null) {
    const pw = int2hwFloat(landState.playWidth)
    const x2 = first.wrap === "left" ? hwAdd(X, pw) : hwSub(X, pw)
    rects.push(drawTunnelReal(x2, Y, v, HalfWidth).rect)
  }
  return rects
}

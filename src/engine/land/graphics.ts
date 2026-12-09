// Port of uLandGraphics.pas (explosion/line drawing subset used by land generation).
import {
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
} from "../consts.ts"
import { landState } from "./land.ts"

export interface LandRect {
  x: number
  y: number
  w: number
  h: number
}

// uLandGraphics.pas:26 fillType; icePixel arrives with the ice gun (Phase 8)
export enum fillType {
  nullPixel = 0,
  backgroundPixel = 1,
  ebcPixel = 2,
  icePixel = 3,
  addNotHHObj = 4,
  removeNotHHObj = 5,
  addHH = 6,
  removeHH = 7,
  setCurrentHog = 8,
  removeCurrentHog = 9,
}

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

// uVariables.pas:2842 (RGBA bytes R,G,B,A)
export const ExplosionBorderColor = 0xff_80_80_80
export const ExplosionBorderColorNoA = ExplosionBorderColor & 0xff_ff_ff // NOSONAR unsigned color, no wrap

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

// uLandGraphics.pas:76
function drawPixelBG(landX: number, landY: number, pixelX: number, pixelY: number): number {
  const s = landState
  const { Land, LandPixels, LAND_WIDTH } = s
  const idx = landY * LAND_WIDTH + landX
  const land = Land[idx] as number
  if ((land & lfIndestructible) !== 0) return 0
  const px = pixelY * LAND_WIDTH + pixelX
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
function drawPixelEBC(landX: number, landY: number, pixelX: number, pixelY: number): void {
  const s = landState
  const { Land, LandPixels, LAND_WIDTH } = s
  const idx = landY * LAND_WIDTH + landX
  const land = Land[idx] as number
  if ((land & lfIndestructible) !== 0) return
  if ((land & lfBasic) === 0 && (land & lfObject) === 0) return
  LandPixels[pixelY * LAND_WIDTH + pixelX] = ExplosionBorderColor
  Land[idx] = (land | lfDamaged) & ~lfIce
  s.LandDirty[(landY >> 5) * (s.LAND_WIDTH >> 5) + (landX >> 5)] = 1
}

// uLandGraphics.pas:181
function FillLandCircleLineFT(y: number, fromPix: number, toPix: number, fill: fillType): number {
  const s = landState
  const { Land, LandPixels, LAND_WIDTH } = s
  let count = 0
  for (let i = fromPix; i <= toPix; i++) {
    switch (fill) {
      case fillType.backgroundPixel:
        count += drawPixelBG(i, y, i, y)
        break
      case fillType.ebcPixel:
        drawPixelEBC(i, y, i, y)
        break
      case fillType.nullPixel:
        if (
          ((Land[y * LAND_WIDTH + i] as number) & lfIndestructible) === 0 &&
          (!s.disableLandBack || (Land[y * LAND_WIDTH + i] as number) > 255)
        ) {
          LandPixels[y * LAND_WIDTH + i] = ExplosionBorderColorNoA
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

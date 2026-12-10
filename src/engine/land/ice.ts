// Ice drawing of uLandGraphics.pas (ice gun): DrawPixelIce, fillPixelFromIceSprite, DrawIceBreak.
// LandPixels only feed the view (unsynced); the Land lfIce bits are synced.
import { lfDamaged, lfIce, lfLandMask, rqBlurryLand } from "../consts.ts"
import { emit } from "../events.ts"
import { TSprite, TWorldEdge } from "../types.ts"
import { landState } from "./land.ts"
import { spriteImage } from "./placement.ts"
import { AMask } from "./surface.ts"

// uVariables.pas:2844 (RShift 0, GShift 8, BShift 16, AShift 24)
const IceColor = 0xa0_a9_97_44
const IceEdgeColor = 0xff_b2_af_8a
// uConsts.pas:181
const RGB_LUMINANCE_RED = 0.212_671 // NOSONAR
const RGB_LUMINANCE_GREEN = 0.715_16 // NOSONAR
const RGB_LUMINANCE_BLUE = 0.072_169 // NOSONAR

const byte = (c: number, shift: number): number => (c >>> shift) & 0xff

// uLandGraphics.pas:288 blend NewColor over OldColor
function addBgColor(OldColor: number, NewColor: number): number {
  const oAlpha = byte(OldColor, 24)
  const nAlpha = byte(NewColor, 24)
  if (oAlpha === 0 || nAlpha === 0xff) return NewColor
  const mix = (shift: number): number =>
    Math.min(
      255,
      Math.trunc((byte(NewColor, shift) * nAlpha) / 255) +
        Math.trunc((byte(OldColor, shift) * oAlpha * (255 - nAlpha)) / 65_025),
    )
  const a = Math.min(255, oAlpha + nAlpha)
  return ((a << 24) | (mix(16) << 16) | (mix(8) << 8) | mix(0)) >>> 0
}

// LandPixels row width (half with rqBlurryLand)
const pixelRow = (): number =>
  (landState.cReducedQuality & rqBlurryLand) === 0
    ? landState.LAND_WIDTH
    : landState.LAND_WIDTH >> 1

// uLandGraphics.pas:102
const isLandscapeEdge = (weight: number): boolean => weight < 8 && weight >= 2

// uLandGraphics.pas:107 free pixels in the 3x3 block (9 at the map border)
function getPixelWeight(x: number, y: number): number {
  const { Land, LAND_WIDTH, LAND_HEIGHT } = landState
  let r = 0
  for (let i = x - 1; i <= x + 1; i++) {
    for (let j = y - 1; j <= y + 1; j++) {
      if (i < 0 || i > LAND_WIDTH - 1 || j < 0 || j > LAND_HEIGHT - 1) return 9
      if (((Land[j * LAND_WIDTH + i] as number) & lfLandMask & ~lfIce) === 0) r++
    }
  }
  return r
}

// uLandGraphics.pas:129 greyscaled land tinted with IceColor and the ice texture
function fillPixelFromIceSprite(pixelX: number, pixelY: number): void {
  const ice = spriteImage(TSprite.sprIceTexture)
  const icePixel = ice.pixels[ice.width * (pixelY % ice.height) + (pixelX % ice.width)] as number
  const { LandPixels } = landState
  const pi = pixelY * pixelRow() + pixelX
  const old = LandPixels[pi] as number
  if (old > 0) {
    // Pascal mixes up the B/G shifts here (kept)
    let w = Math.round(
      byte(old, 0) * RGB_LUMINANCE_RED +
        byte(old, 16) * RGB_LUMINANCE_GREEN +
        byte(old, 8) * RGB_LUMINANCE_BLUE,
    )
    if (w < 128) w += 128
    if (w > 255) w = 255
    const grey = ((w | (w << 16) | (w << 8) | (old & AMask)) >>> 0) as number
    LandPixels[pi] = addBgColor(addBgColor(grey, IceColor), icePixel)
    return
  }
  let c = addBgColor(((IceColor & ~AMask) | (0xe8 << 24)) >>> 0, icePixel)
  // keep sea ice erasable as background
  if (c >>> 24 === 255) c = ((c & ~AMask) | (254 << 24)) >>> 0
  LandPixels[pi] = c
}

// uLandGraphics.pas:162
export function DrawPixelIce(landX: number, landY: number, pixelX: number, pixelY: number): void {
  const s = landState
  const { Land, LandPixels, LAND_WIDTH } = s
  const li = landY * LAND_WIDTH + landX
  const land = Land[li] as number
  if ((land & lfIce) !== 0) return
  if (pixelX < s.leftX || pixelX > s.rightX || pixelY < s.topY) return
  const pi = pixelY * pixelRow() + pixelX
  if (isLandscapeEdge(getPixelWeight(landX, landY))) {
    // Pascal compares the unshifted alpha: the first branch never matches (kept)
    const a = ((LandPixels[pi] as number) & AMask) >>> 0
    if (a < 255 && a > 0) LandPixels[pi] = ((IceEdgeColor & ~AMask) | a) >>> 0
    else if (a < 255 || land > 255) LandPixels[pi] = IceEdgeColor
  } else if (land > 255) fillPixelFromIceSprite(pixelX, pixelY)
  if (land > 255) Land[li] = land | (lfIce & ~lfDamaged)
}

// uLandGraphics.pas:393 ice sheet on the water (or at a sea world edge)
export function DrawIceBreak(x: number, y: number, iceRadius: number, iceHeight: number): void {
  const s = landState
  const { Land, LAND_WIDTH, LAND_HEIGHT, cWaterLine } = s
  let iceT = 0
  let iceB = Math.min(cWaterLine, LAND_HEIGHT - 1)
  let iceL = 0
  let iceR = LAND_WIDTH - 1
  if (s.WorldEdge !== TWorldEdge.weNone) {
    iceL = Math.max(s.leftX, iceL)
    iceR = Math.min(s.rightX, iceR)
  }
  if (y >= cWaterLine) {
    iceL = Math.max(x - iceRadius, iceL)
    iceR = Math.min(x + iceRadius, iceR)
    iceT = Math.max(cWaterLine - iceHeight, iceT)
  } else {
    iceT = Math.max(y - iceRadius, iceT)
    iceB = Math.min(y + iceRadius, iceB)
    if (x <= s.leftX) iceR = Math.min(s.leftX + iceHeight, iceR)
    else iceL = Math.max(s.rightX - iceHeight, iceL)
  }
  if (iceL > iceR || iceT > iceB) return
  const half = (s.cReducedQuality & rqBlurryLand) === 0 ? 0 : 1
  for (let i = iceL; i <= iceR; i++) {
    for (let j = iceT; j <= iceB; j++) {
      if (Land[j * LAND_WIDTH + i] !== 0) continue
      Land[j * LAND_WIDTH + i] = lfIce
      fillPixelFromIceSprite(i >> half, j >> half)
    }
  }
  emit({ type: "landChanged", rect: { x: iceL, y: iceT, w: iceR - iceL + 1, h: iceB - iceT + 1 } })
}

// Port of uLandUtils.pas and the land-related globals of uVariables.pas.
// Land is the collision mask (one Word per pixel), LandPixels the RGBA render buffer in LandView
// byte order (bytes R,G,B,A = little-endian value 0xAABBGGRR).
import { cWorldEdgeDist, rqBlurryLand } from "../consts.ts"
import { TMapGen, TWorldEdge } from "../types.ts"

// uVariables.pas: game config + land state shared by the land modules (Pascal globals).
export const landState = {
  LAND_WIDTH: 0,
  LAND_HEIGHT: 0,
  LAND_WIDTH_MASK: 0,
  LAND_HEIGHT_MASK: 0,
  Land: new Uint16Array(0),
  LandPixels: new Uint32Array(0),
  LandDirty: new Uint8Array(0),
  cWaterLine: 0,
  leftX: 0,
  rightX: 0,
  topY: 0,
  playWidth: 0,
  playHeight: 0,
  hasBorder: false,
  hasGirders: false,
  MaxHedgehogs: 0,
  disableLandBack: false,
  cMapGen: TMapGen.mgRandom as TMapGen,
  cTemplateFilter: 0,
  cFeatureSize: 12,
  WorldEdge: TWorldEdge.weNone as TWorldEdge,
  GameFlags: 0,
  cReducedQuality: 0,
}

// uLandGraphics.pas:62 calculatePixelsCoordinates as a LandPixels index (half res with rqBlurryLand)
export function pixelIndex(x: number, y: number): number {
  const s = landState
  return (s.cReducedQuality & rqBlurryLand) === 0
    ? y * s.LAND_WIDTH + x
    : (y >> 1) * (s.LAND_WIDTH >> 1) + (x >> 1)
}

// uUtils.pas:440
export function toPowerOf2(i: number): number {
  let p = 1
  // doubling instead of <<= 1: a signed shift overflows past 2^30 and never terminates
  while (p < i && p < 0x80_00_00_00) p *= 2
  return p
}

// uLandUtils.pas:10
export function ResizeLand(width: number, height: number): void {
  const potW = toPowerOf2(width)
  const potH = toPowerOf2(height)
  const s = landState
  const resized = potW !== s.LAND_WIDTH || potH !== s.LAND_HEIGHT
  if (resized) {
    s.LAND_WIDTH = potW
    s.LAND_HEIGHT = potH
    s.LAND_WIDTH_MASK = ~(potW - 1)
    s.LAND_HEIGHT_MASK = ~(potH - 1)
    s.cWaterLine = potH
    s.Land = new Uint16Array(potW * potH)
    s.LandDirty = new Uint8Array((potH >> 5) * (potW >> 5))
  }
  // also when only rqBlurryLand changed (Pascal starts each game in a fresh process)
  const pixels = (s.cReducedQuality & rqBlurryLand) === 0 ? potW * potH : (potW >> 1) * (potH >> 1)
  if (resized || s.LandPixels.length !== pixels) s.LandPixels = new Uint32Array(pixels)
}

// first land pixel column from the left (or right) edge, scanning bottom-up like Pascal
function findEdgeLand(fromLeft: boolean): number | null {
  const { Land, LAND_WIDTH, LAND_HEIGHT } = landState
  const lx = LAND_WIDTH - 1
  for (let n = 0; n <= lx; n++) {
    const cx = fromLeft ? n : lx - n
    for (let cy = LAND_HEIGHT - 1; cy >= 0; cy--) {
      if (Land[cy * LAND_WIDTH + cx] !== 0) return cx
    }
  }
  return null
}

// uLandUtils.pas:36
export function InitWorldEdges(): void {
  const s = landState
  s.playHeight = s.LAND_HEIGHT
  s.topY = 0
  const lx = s.LAND_WIDTH - 1

  // don't change world edges for drawn maps (adjusted in GenDrawnMap)
  if (s.cMapGen === TMapGen.mgDrawn) return

  if (s.WorldEdge === TWorldEdge.weNone) {
    s.playWidth = s.LAND_WIDTH
    s.leftX = 0
    s.rightX = lx
    return
  }
  if (s.cMapGen === TMapGen.mgForts && s.WorldEdge === TWorldEdge.weWrap) return

  const left = findEdgeLand(true)
  if (left !== null) s.leftX = Math.max(0, left - cWorldEdgeDist)
  const right = findEdgeLand(false)
  if (right !== null) s.rightX = Math.min(lx, right + cWorldEdgeDist)
  s.playWidth = s.rightX + 1 - s.leftX
}

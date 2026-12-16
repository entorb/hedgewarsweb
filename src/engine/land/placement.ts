// Sprite placement on land (girder, rubber, teleport target check): uLandGraphics.pas TryPlaceOnLand,
// uCollisions.pas CheckGearsUnderSprite. The view/test registers the sprite images (Pascal SpritesData[].Surface).
import { lfBasic, lfIce, lfObject } from "../consts.ts"
import { emit } from "../events.ts"
import { hwRound } from "../fixed.ts"
import type { TGear } from "../gears/gear.ts"
import { TGearType, type TSprite } from "../types.ts"
import { vars } from "../variables.ts"
import { landState, pixelIndex } from "./land.ts"
import { AMask, type TRgbaImage } from "./surface.ts"

// frame size of a sprite sheet, columns run top to bottom (Frame mod rows = row)
interface SpriteSurface {
  image: TRgbaImage
  w: number
  h: number
}
const surfaces = new Map<TSprite, SpriteSurface>()

export function setSpriteSurface(spr: TSprite, image: TRgbaImage, w: number, h: number): void {
  surfaces.set(spr, { image, w, h })
}

const surfaceOf = (spr: TSprite): SpriteSurface => {
  const s = surfaces.get(spr)
  if (!s) throw new Error(`no surface for sprite ${spr}`)
  return s
}

// the registered sprite image (Pascal SpritesData[spr].Surface)
export const spriteImage = (spr: TSprite): TRgbaImage => surfaceOf(spr).image

export const spriteFrameSize = (spr: TSprite): { w: number; h: number } => surfaceOf(spr)

// index of the first pixel of `Frame` in the sheet
function frameOrigin(s: SpriteSurface, Frame: number): number {
  const rows = Math.trunc(s.image.height / s.h)
  return (Frame % rows) * s.h * s.image.width + Math.trunc(Frame / rows) * s.w
}

export interface PlaceOptions {
  Frame?: number
  doPlace: boolean
  outOfMap?: boolean // only check (placing disabled), land outside the map counts as free
  force?: boolean
  LandFlags?: number
}

const opaque = (s: SpriteSurface, o: number, x: number, y: number): boolean =>
  ((s.image.pixels[o + y * s.image.width + x] as number) & AMask) !== 0

// uLandGraphics.pas:742 may land pixel (gx, gy) be covered?
function pixelBlocked(gx: number, gy: number, opts: PlaceOptions): boolean {
  const { Land, LAND_WIDTH, LAND_HEIGHT, topY, leftX, rightX } = landState
  const inMap = gy < LAND_HEIGHT && gy >= 0 && gx < LAND_WIDTH && gx >= 0
  const occupied = !opts.force && inMap && (Land[gy * LAND_WIDTH + gx] as number) !== 0
  if (opts.outOfMap) return occupied
  return gy <= topY || gy >= LAND_HEIGHT || gx <= leftX || gx >= rightX || occupied
}

// does the opaque part of the sprite fit the free land at (cpX, cpY)?
function fits(
  s: SpriteSurface,
  o: number,
  at: { x: number; y: number },
  opts: PlaceOptions,
): boolean {
  for (let y = 0; y < s.h; y++) {
    for (let x = 0; x < s.w; x++) {
      if (opaque(s, o, x, y) && pixelBlocked(at.x + x, at.y + y, opts)) return false
    }
  }
  return true
}

// uLandGraphics.pas:790 collision value and pixel of one sprite pixel
function placePixel(gx: number, gy: number, color: number, LandFlags: number): void {
  const { Land, LandPixels, LAND_WIDTH } = landState
  const li = gy * LAND_WIDTH + gx
  const gp = pixelIndex(gx, gy)
  const solid = (LandPixels[gp] as number) >>> 24 > 128 && (LandFlags & (lfObject | lfIce)) === 0
  if ((LandFlags & lfBasic) !== 0 || solid) Land[li] = lfBasic | LandFlags
  else if ((LandFlags & lfIce) === 0) Land[li] = lfObject | LandFlags
  else Land[li] = LandFlags
  LandPixels[gp] = color
}

// uLandGraphics.pas:714 shortcut: no flip/behind/tint variants (only girders and masks need it), add with ForcePlaceOnLand
export function TryPlaceOnLand(
  cpX: number,
  cpY: number,
  Obj: TSprite,
  opts: PlaceOptions,
): boolean {
  const s = surfaceOf(Obj)
  const o = frameOrigin(s, opts.Frame ?? 0)
  if (!fits(s, o, { x: cpX, y: cpY }, opts)) return false
  if (!opts.doPlace || opts.outOfMap) return true
  for (let y = 0; y < s.h; y++) {
    for (let x = 0; x < s.w; x++) {
      if (opaque(s, o, x, y))
        placePixel(
          cpX + x,
          cpY + y,
          s.image.pixels[o + y * s.image.width + x] as number,
          opts.LandFlags ?? 0,
        )
    }
  }
  const { LAND_WIDTH, LAND_HEIGHT, topY, leftX } = landState
  const x = Math.max(cpX, leftX)
  const y = Math.max(cpY, topY)
  emit({
    type: "landChanged",
    rect: { x, y, w: Math.min(cpX + s.w, LAND_WIDTH) - x, h: Math.min(cpY + s.h, LAND_HEIGHT) - y },
  })
  return true
}

// uLandGraphics.pas:855 shortcut: only the plain erase (no LandFlags match, no flip), add them when a caller needs them
export function EraseLand(cpX: number, cpY: number, Obj: TSprite, Frame: number): void {
  const s = surfaceOf(Obj)
  const o = frameOrigin(s, Frame)
  const { Land, LandPixels, LAND_WIDTH, LAND_HEIGHT, topY, leftX, rightX } = landState
  const outside = (px: number, py: number): boolean =>
    py <= topY || py >= LAND_HEIGHT || px <= leftX || px >= rightX
  for (let y = 0; y < s.h; y++) {
    for (let x = 0; x < s.w; x++) if (opaque(s, o, x, y) && outside(cpX + x, cpY + y)) return
  }
  for (let y = 0; y < s.h; y++) {
    for (let x = 0; x < s.w; x++) {
      if (!opaque(s, o, x, y)) continue
      LandPixels[pixelIndex(cpX + x, cpY + y)] = 0
      Land[(cpY + y) * LAND_WIDTH + cpX + x] = 0
    }
  }
  // Pascal uses the whole sheet size here (kept)
  const x = Math.max(cpX, leftX)
  const y = Math.max(cpY, topY)
  const w = Math.min(cpX + s.image.width, LAND_WIDTH) - x
  emit({
    type: "landChanged",
    rect: { x, y, w, h: Math.min(cpY + s.image.height, LAND_HEIGHT) - y },
  })
}

// uLandGraphics.pas ForcePlaceOnLand (inline): place even over existing land
export const ForcePlaceOnLand = (
  cpX: number,
  cpY: number,
  Obj: TSprite,
  opts: { Frame: number; LandFlags: number },
): boolean =>
  TryPlaceOnLand(cpX, cpY, Obj, { ...opts, doPlace: true, outOfMap: false, force: true })

const underSpriteKinds = new Set<TGearType>([
  TGearType.gtCase,
  TGearType.gtExplosives,
  TGearType.gtTarget,
  TGearType.gtKnife,
  TGearType.gtMine,
  TGearType.gtHedgehog,
  TGearType.gtSMine,
])

const countsUnderSprite = (g: TGear): boolean =>
  g.Kind === TGearType.gtAirMine || (underSpriteKinds.has(g.Kind) && g.CollisionIndex === -1)

// does the gear's circle touch an opaque pixel of the sprite at (sprX, sprY)?
function gearOverlaps(
  s: SpriteSurface,
  o: number,
  at: { x: number; y: number },
  g: TGear,
): boolean {
  const gx = hwRound(g.X)
  const gy = hwRound(g.Y)
  const r = g.Radius + 1
  for (let y = gy - r; y <= gy + r; y++) {
    for (let x = gx - r; x <= gx + r; x++) {
      const inside = x >= at.x && x < at.x + s.w && y >= at.y && y < at.y + s.h
      if (inside && (x - gx) ** 2 + (y - gy) ** 2 <= r * r && opaque(s, o, x - at.x, y - at.y))
        return true
    }
  }
  return false
}

// uCollisions.pas:1025 does a free-standing gear overlap the sprite's opaque pixels?
export function CheckGearsUnderSprite(
  Sprite: TSprite,
  sprX: number,
  sprY: number,
  Frame: number,
): boolean {
  const s = surfaceOf(Sprite)
  const o = frameOrigin(s, Frame)
  for (let g: TGear | null = vars.GearsList; g !== null; g = g.NextGear) {
    if (countsUnderSprite(g) && gearOverlaps(s, o, { x: sprX, y: sprY }, g)) return true
  }
  return false
}

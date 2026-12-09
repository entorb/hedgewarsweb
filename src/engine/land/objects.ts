// Port of uLandObjects.pas: blitting land objects into Land/LandPixels, girders, theme objects, sprays.
import {
  gfDisableLandObjects,
  lfAllObjMask,
  lfBasic,
  lfBouncy,
  lfIce,
  lfIndestructible,
  lfLandMask,
  lfObject,
} from "../consts.ts"
import { GetRandom } from "../random.ts"
import { landState, pixelIndex } from "./land.ts"
import { AMask, copyToXY, type TRgbaImage } from "./surface.ts"
import type { TSDL_Rect } from "./templates.ts"
import { type TSprayObject, type TThemeObject, themeState } from "./theme.ts"

// uLandObjects.pas:41
const MaxRects = 512

// uLandObjects.pas:87
export function SetLand(Pixel: number): number | null {
  const a = (Pixel & AMask) !== 0
  const r = (Pixel & 0xff) !== 0
  const g = (Pixel & 0xff_00) !== 0
  const b = (Pixel & 0xff_00_00) !== 0
  if (!a) return 0
  if (r && g && b) return lfObject // whiteish
  if (!(r || g || b)) {
    landState.disableLandBack = false // blackish
    return lfBasic
  }
  if (r && !g && !b) return lfIndestructible // reddish
  if (!(r || g) && b) return lfObject | lfIce // blueish
  if (!r && g && !b) return lfObject | lfBouncy // greenish
  return null // other colors leave Land unchanged
}

// uLandObjects.pas:117
const LerpByte = (src: number, dst: number, l: number): number =>
  Math.trunc(((255 - l) * src + l * dst) / 255)

// blends land pixel `over` onto object pixel `under`, weighted by the object alpha (uLandObjects.pas:157-166)
function blendUnder(over: number, under: number, alpha: number): number {
  return (
    (LerpByte(over & 0xff, under & 0xff, alpha) |
      (LerpByte((over >>> 8) & 0xff, (under >>> 8) & 0xff, alpha) << 8) |
      (LerpByte((over >>> 16) & 0xff, (under >>> 16) & 0xff, alpha) << 16) |
      (LerpByte(alpha, 255, over >>> 24) << 24)) >>>
    0
  )
}

// object pixel under existing land pixels (uLandObjects.pas:153)
function blitPixel(px: number, color: number): void {
  const { LandPixels } = landState
  const landColor = LandPixels[px] as number
  const alpha = landColor >>> 24
  if ((color & AMask) === 0 || alpha === 255) return
  LandPixels[px] = alpha === 0 ? color : blendUnder(color, landColor, alpha)
}

export interface TBlitOptions {
  Width?: number
  LandFlags?: number
  Flip?: boolean
}

// uLandObjects.pas:122
export function BlitImageAndGenerateCollisionInfo(
  cpX: number,
  cpY: number,
  Image: TRgbaImage,
  opts: TBlitOptions = {},
): void {
  const { Land, LAND_WIDTH } = landState
  const Width = opts.Width || Image.width
  const LandFlags = opts.LandFlags ?? 0
  const p = Image.pixels
  for (let y = 0; y < Image.height; y++) {
    const row = y * Image.width
    for (let x = 0; x < Width; x++) {
      const color = p[row + (opts.Flip ? Image.width - 1 - x : x)] as number
      blitPixel(pixelIndex(cpX + x, cpY + y), color)
      const li = (cpY + y) * LAND_WIDTH + cpX + x
      if ((color & AMask) !== 0 && (Land[li] as number) <= lfAllObjMask)
        Land[li] = lfObject | LandFlags
    }
  }
}

// uLandObjects.pas:187 overlay on top of the land pixels
export function BlitOverlayAndGenerateCollisionInfo(
  cpX: number,
  cpY: number,
  Image: TRgbaImage,
): void {
  const { Land, LandPixels, LAND_WIDTH } = landState
  const p = Image.pixels
  for (let y = 0; y < Image.height; y++) {
    for (let x = 0; x < Image.width; x++) {
      let color = p[y * Image.width + x] as number
      if ((color & AMask) === 0) continue
      const px = pixelIndex(cpX + x, cpY + y)
      const alpha = color >>> 24
      const landColor = LandPixels[px] as number
      if (alpha !== 0xff && landColor !== 0) color = blendUnder(landColor, color, alpha)
      LandPixels[px] = color
      const li = (cpY + y) * LAND_WIDTH + cpX + x
      if ((Land[li] as number) <= lfAllObjMask) Land[li] = lfObject
    }
  }
}

// a mask smaller than its image leaves the uncovered part's collision unchanged
const maskLand = (Mask: TRgbaImage, x: number, y: number): number | null =>
  x < Mask.width && y < Mask.height ? SetLand(Mask.pixels[y * Mask.width + x] as number) : null

// uLandObjects.pas:239 object image + collision from a mask image (SetLand colors)
export function BlitImageUsingMask(
  cpX: number,
  cpY: number,
  Image: TRgbaImage,
  Mask: TRgbaImage,
): void {
  const { Land, LAND_WIDTH } = landState
  for (let y = 0; y < Image.height; y++) {
    for (let x = 0; x < Image.width; x++) {
      blitPixel(pixelIndex(cpX + x, cpY + y), Image.pixels[y * Image.width + x] as number)
      const li = (cpY + y) * LAND_WIDTH + cpX + x
      const lw = Land[li] as number
      if (lw <= lfAllObjMask || (lw & lfObject) !== 0) {
        const v = maskLand(Mask, x, y)
        if (v !== null) Land[li] = v
      }
    }
  }
}

// uLandObjects.pas:298 occupied rects (Pascal Rects/RectCount)
let Rects: TSDL_Rect[] = []

function AddRect(x: number, y: number, w: number, h: number): void {
  Rects.push({ x, y, w, h })
  if (Rects.length >= MaxRects) throw new Error("AddRect: overflow")
}

// uLandObjects.pas:311
function InitRects(): void {
  Rects = []
}

// uLandObjects.pas:322
function CheckIntersect(x1: number, y1: number, w1: number, h1: number): boolean {
  return Rects.some((r) => r.x < x1 + w1 && x1 < r.x + r.w && r.y < y1 + h1 && y1 < r.y + r.h)
}

// uLandObjects.pas:338
function CountNonZeroz(x: number, y: number, h: number): number {
  const { Land, LAND_WIDTH } = landState
  let lRes = 0
  for (let i = y; i < y + h; i++) if (Land[i * LAND_WIDTH + x] !== 0) lRes++
  return lRes
}

// uLandObjects.pas:361-368 left end of a girder span at height y
function girderLeft(gX: number, y: number, girderHeight: number): { x1: number; k: number } {
  const { leftX } = landState
  let x1 = gX
  while (x1 > leftX + 150 && CountNonZeroz(x1, y, girderHeight) === 0) x1 -= 2
  const i = x1 - 12
  let k: number
  do {
    k = CountNonZeroz(x1, y, girderHeight)
    x1 -= 2
  } while (!(x1 < leftX + 100 || k === 0 || k === girderHeight || x1 < i))
  return { x1: x1 + 2, k }
}

// uLandObjects.pas:373-380 right end of a girder span
function girderRight(
  gX: number,
  x1: number,
  y: number,
  girderHeight: number,
): { x2: number; k: number } {
  const { rightX } = landState
  let x2 = gX
  while (x2 < rightX - 100 && CountNonZeroz(x2, y, girderHeight) === 0) x2 += 2
  const i = x2 + 12
  let k: number
  do {
    x2 += 2
    k = CountNonZeroz(x2, y, girderHeight)
  } while (!(x2 >= rightX - 150 || k === 0 || k === girderHeight || x2 > i || x2 - x1 >= 900))
  return { x2, k }
}

// uLandObjects.pas:349
function AddGirder(gX: number, girSurf: TRgbaImage): boolean {
  const s = landState
  const girderHeight = girSurf.height
  let y = s.topY + 150
  let x1 = 0
  let x2 = 0
  do {
    y += 24
    const left = girderLeft(gX, y, girderHeight)
    x1 = left.x1
    if (left.k === girderHeight) {
      const right = girderRight(gX, x1, y, girderHeight)
      x2 = right.x2
      if (
        x2 < s.rightX - 100 &&
        right.k === girderHeight &&
        x2 - x1 > 200 &&
        x2 - x1 < 900 &&
        !CheckIntersect(x1 - 32, y - 64, x2 - x1 + 64, 144)
      )
        break
    }
    x1 = 0
  } while (y <= s.LAND_HEIGHT - 125)

  if (x1 <= 0) return false
  for (let rx = x1; rx < x2; rx += girSurf.width) {
    BlitImageAndGenerateCollisionInfo(rx, y, girSurf, {
      Width: Math.min(x2 - rx, girSurf.width),
      LandFlags: themeState.cIce ? lfIce : 0,
    })
  }
  AddRect(x1 - 8, y - 32, x2 - x1 + 16, 80)
  return true
}

const landAt = (y: number, x: number): number =>
  landState.Land[y * landState.LAND_WIDTH + x] as number

// uLandObjects.pas:413 CheckLand, top/bottom rows from both ends (hot loop: no allocations)
function rowsEqual(
  rx: number,
  bx: number,
  [ry, by, w]: readonly [number, number, number],
  Color: number,
): boolean {
  const { Land, LAND_WIDTH, LAND_WIDTH_MASK, LAND_HEIGHT_MASK } = landState
  const top = ry * LAND_WIDTH
  const bottom = by * LAND_WIDTH
  if ((ry & LAND_HEIGHT_MASK) !== 0 || (by & LAND_HEIGHT_MASK) !== 0)
    return bx - Math.trunc(w / 2) - 1 < rx
  for (let tmpx = rx, tmpx2 = bx; tmpx <= bx - Math.trunc(w / 2) - 1; tmpx++, tmpx2--) {
    if ((tmpx & LAND_WIDTH_MASK) !== 0 || (tmpx2 & LAND_WIDTH_MASK) !== 0) return false
    if (Land[top + tmpx] !== Color || Land[bottom + tmpx] !== Color) return false
    if (Land[top + tmpx2] !== Color || Land[bottom + tmpx2] !== Color) return false
  }
  return true
}

// uLandObjects.pas:413 CheckLand, left/right columns from both ends
function colsEqual(
  ry: number,
  by: number,
  [rx, bx, h]: readonly [number, number, number],
  Color: number,
): boolean {
  const { Land, LAND_WIDTH, LAND_WIDTH_MASK, LAND_HEIGHT_MASK } = landState
  if ((rx & LAND_WIDTH_MASK) !== 0 || (bx & LAND_WIDTH_MASK) !== 0)
    return by - Math.trunc(h / 2) - 1 < ry + 1
  for (let tmpy = ry + 1, tmpy2 = by - 1; tmpy <= by - Math.trunc(h / 2) - 1; tmpy++, tmpy2--) {
    if ((tmpy & LAND_HEIGHT_MASK) !== 0 || (tmpy2 & LAND_HEIGHT_MASK) !== 0) return false
    const a = tmpy * LAND_WIDTH
    const b = tmpy2 * LAND_WIDTH
    if (Land[a + rx] !== Color || Land[a + bx] !== Color) return false
    if (Land[b + rx] !== Color || Land[b + bx] !== Color) return false
  }
  return true
}

// uLandObjects.pas:413 rect outline (top/bottom rows, left/right columns) all equal Color
function CheckLand(rect: TSDL_Rect, dX: number, dY: number, Color: number): boolean {
  const rx = rect.x + dX
  const ry = rect.y + dY
  const bx = rx + rect.w
  const by = ry + rect.h
  return rowsEqual(rx, bx, [ry, by, rect.w], Color) && colsEqual(ry, by, [rx, bx, rect.h], Color)
}

// uLandObjects.pas:448 any outline pixel has LandType
function CheckLandAny(rect: TSDL_Rect, dX: number, dY: number, LandType: number): boolean {
  const { Land, LAND_WIDTH, LAND_WIDTH_MASK, LAND_HEIGHT_MASK } = landState
  const rx = rect.x + dX
  const ry = rect.y + dY
  const bx = rx + rect.w - 1
  const by = ry + rect.h - 1
  if (
    ((rx & LAND_WIDTH_MASK) |
      (bx & LAND_WIDTH_MASK) |
      (ry & LAND_HEIGHT_MASK) |
      (by & LAND_HEIGHT_MASK)) !==
    0
  )
    return false
  const hit = (y: number, x: number): boolean =>
    ((Land[y * LAND_WIDTH + x] as number) & LandType) !== 0
  for (let x = rx; x <= bx; x++) if (hit(ry, x) || hit(by, x)) return true
  for (let y = ry; y <= by; y++) if (hit(y, rx) || hit(y, bx)) return true
  return false
}

// uLandObjects.pas:483-495 overlays inside the map and not on other objects
function overlaysFit(x: number, y: number, Obj: TThemeObject): boolean {
  const { LAND_WIDTH_MASK, LAND_HEIGHT_MASK } = landState
  return Obj.overlays.every((o) => {
    const x1 = o.Position.x + x
    const y1 = o.Position.y + y
    const x2 = x1 + o.Width - 1
    const y2 = y1 + o.Height - 1
    const inside =
      ((LAND_WIDTH_MASK & x1) |
        (LAND_HEIGHT_MASK & y1) |
        (LAND_WIDTH_MASK & x2) |
        (LAND_HEIGHT_MASK & y2)) ===
      0
    return inside && !CheckIntersect(x1, y1, o.Width, o.Height)
  })
}

// perf: false when CheckLand(r, dX, dY, Color) surely fails on its first pixel (top-left corner)
function cornerOk(r: TSDL_Rect, dX: number, dY: number, Color: number): boolean {
  const { LAND_WIDTH_MASK, LAND_HEIGHT_MASK } = landState
  const x = r.x + dX
  const y = r.y + dY
  if (r.w < 1 || (x & LAND_WIDTH_MASK) !== 0 || (y & LAND_HEIGHT_MASK) !== 0) return true
  return landAt(y, x) === Color
}

// perf: corner pixels of all inland/outland rects before any full outline walk
function cornersOk(x: number, y: number, Obj: TThemeObject): boolean {
  for (const r of Obj.inland) if (!cornerOk(r, x, y, lfBasic)) return false
  for (const r of Obj.outland) if (!cornerOk(r, x, y, 0)) return false
  return true
}

// uLandObjects.pas:477 (all checks are pure, so the cheap ones run first)
function CheckCanPlace(x: number, y: number, Obj: TThemeObject): boolean {
  if (!cornersOk(x, y, Obj)) return false
  if (!overlaysFit(x, y, Obj)) return false
  if (!Obj.inland.every((r) => CheckLand(r, x, y, lfBasic))) return false
  if (!Obj.outland.every((r) => CheckLand(r, x, y, 0))) return false
  if (Obj.anchors.length > 0 && !Obj.anchors.some((r) => CheckLandAny(r, x, y, lfLandMask)))
    return false
  return !CheckIntersect(x, y, Obj.Width, Obj.Height)
}

// uLandObjects.pas:551-559 place Obj at ar[i] with its overlays
function putObject(Obj: TThemeObject, p: { x: number; y: number }): void {
  if (Obj.Mask === null) BlitImageAndGenerateCollisionInfo(p.x, p.y, Obj.Surf)
  else BlitImageUsingMask(p.x, p.y, Obj.Surf, Obj.Mask)
  AddRect(p.x, p.y, Obj.Width, Obj.Height)
  for (const o of Obj.overlays) {
    BlitOverlayAndGenerateCollisionInfo(p.x + o.Position.x, p.y + o.Position.y, o.Surf)
    AddRect(p.x + o.Position.x, p.y + o.Position.y, Obj.Width, Obj.Height)
  }
}

const MaxPointsIndex = 2047

interface TPoints {
  ar: { x: number; y: number }[]
  cnt: number
}

// uLandObjects.pas:519 TryPut, one column of candidate positions; true when the buffer is full
function tryPutColumn(Obj: TThemeObject, x: number, atBottom: boolean, pts: TPoints): boolean {
  const s = landState
  let y = s.topY + 32 // leave room for a hedgie to teleport in
  do {
    if (atBottom) y = s.LAND_HEIGHT - Obj.Height
    if (CheckCanPlace(x, y, Obj)) {
      pts.ar[pts.cnt] = { x, y }
      if (pts.cnt >= MaxPointsIndex) return true
      pts.cnt++
    }
    y += 3
  } while (y < s.LAND_HEIGHT - Obj.Height)
  return false
}

// uLandObjects.pas:519
function TryPut(Obj: TThemeObject): boolean {
  const s = landState
  if (Obj.Maxcnt === 0) return false
  const pts: TPoints = { ar: [], cnt: 0 }
  const first = Obj.inland[0]
  const atBottom = first?.x === 0 && first.y === 0 && first.w === 0 && first.h === 0
  let x = s.leftX
  do {
    // buffer is full: do not check the rest land
    if (tryPutColumn(Obj, x, atBottom, pts)) x = s.LAND_WIDTH
    x += GetRandom(6) + 3
  } while (x < s.rightX - Obj.Width)
  if (pts.cnt === 0) {
    Obj.Maxcnt = 0
    return false
  }
  putObject(Obj, pts.ar[GetRandom(pts.cnt)] as { x: number; y: number })
  Obj.Maxcnt--
  return true
}

interface TSprayScan extends TPoints {
  x: number
  y: number
}

// uLandObjects.pas:577 TryPut2, one column, wrapping once to the top
function sprayColumn(Obj: TSprayObject, r: TSDL_Rect, yStart: number, st: TSprayScan): void {
  const MaxSprayIndex = 8095
  let yWraps = 0
  do {
    if (
      CheckLand(r, st.x, st.y - 8, lfBasic) &&
      !CheckIntersect(st.x, st.y, Obj.Width, Obj.Height)
    ) {
      st.ar[st.cnt] = { x: st.x, y: st.y }
      if (st.cnt >= MaxSprayIndex) {
        // Pascal quirk: does not stop the scan, the wraps restart it
        st.y = 0xff_00_00_00
        st.x = 0xff_00_00_00
      } else st.cnt++
    }
    st.y += 12
    if (st.y >= landState.LAND_HEIGHT - Obj.Height - 8 || (yWraps > 0 && st.y >= yStart)) {
      yWraps++
      st.y = 8
    }
  } while (yWraps <= 1)
}

// uLandObjects.pas:577 candidate spray positions; Pascal scans the whole map from a random start
function sprayCandidates(Obj: TSprayObject): { x: number; y: number }[] {
  const s = landState
  let xWraps = 0
  const xStart = GetRandom(s.LAND_WIDTH - Obj.Width)
  const yStart = 8 + GetRandom(s.LAND_HEIGHT - Obj.Height - 16)
  const st: TSprayScan = { ar: [], cnt: 0, x: xStart, y: yStart }
  const r: TSDL_Rect = { x: 0, y: 0, w: Obj.Width, h: Obj.Height + 16 }
  do {
    sprayColumn(Obj, r, yStart, st)
    st.x += GetRandom(12) + 12
    if (st.x >= s.LAND_WIDTH - Obj.Width || (xWraps > 0 && st.x >= xStart)) {
      xWraps++
      st.x = 0
    }
  } while (xWraps <= 1)
  return st.ar.slice(0, st.cnt)
}

// uLandObjects.pas:577
function TryPut2(Obj: TSprayObject, Surface: TRgbaImage): boolean {
  if (Obj.Maxcnt === 0) return false
  const ar = sprayCandidates(Obj)
  if (ar.length === 0) {
    Obj.Maxcnt = 0
    return false
  }
  const p = ar[GetRandom(ar.length)] as { x: number; y: number }
  copyToXY(Obj.Surf, Surface, p.x, p.y)
  AddRect(p.x - 32, p.y - 32, Obj.Width + 64, Obj.Height + 64)
  Obj.Maxcnt--
  return true
}

// uLandObjects.pas:1153/1177 round robin from a random start until nothing fits anymore
function placeAll<T extends { Maxcnt: number }>(objs: T[], put: (o: T) => boolean): void {
  if (objs.length === 0) return
  // Maxcnt is proportional to map size, but allow objects to span even if we're on a tiny map
  for (const o of objs) o.Maxcnt = Math.max(1, Math.trunc((o.Maxcnt * landState.MaxHedgehogs) / 18))
  let b: boolean
  do {
    const t = GetRandom(objs.length)
    b = false
    for (let i = 0; i < objs.length; i++) {
      const o = objs[(i + t) % objs.length] as T
      // Pascal `b:= b or TryPut(…)` short-circuits: after one success the rest of the round is skipped
      if (o.Maxcnt !== 0) b = b || put(o)
    }
  } while (b)
}

// uLandObjects.pas:1201 girders + theme objects, after the land surface is done
export function AddObjects(girSurf: TRgbaImage | undefined): void {
  const s = landState
  InitRects()
  if (s.hasGirders) {
    if (!girSurf) throw new Error("AddObjects: Girder.png missing")
    const g = Math.max(Math.trunc(s.playWidth / 8), 256)
    let i = s.leftX + g
    do {
      AddGirder(i, girSurf)
      i += g
    } while (i <= s.rightX - g)
  }
  if ((s.GameFlags & gfDisableLandObjects) === 0) placeAll(themeState.ThemeObjects, TryPut)
}

// uLandObjects.pas:1241 sprays are painted into the pre-land surface
export function AddOnLandObjects(Surface: TRgbaImage): void {
  InitRects()
  placeAll(themeState.SprayObjects, (o) => TryPut2(o, Surface))
}

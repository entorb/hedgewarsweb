// Port of uLandGenTemplateBased.pas and uLand.SelectTemplate: template-based map generation.
import { lfBasic } from "../consts.ts"
import { DistanceI } from "../fixed.ts"
import { _0_2 } from "../fixedConsts.ts"
import { GetRandom } from "../random.ts"
import { landState, ResizeLand } from "./land.ts"
import { BezierizeEdge, DrawEdge, FillLand, type TPixAr } from "./outline.ts"
import {
  CavernTemplates,
  GroupedTemplatesCount,
  LargeTemplates,
  MediumTemplates,
  NTPX,
  SmallTemplates,
  type TEdgeTemplate,
  TemplateCounts,
  type TPoint,
  type TSDL_Rect,
  WackyTemplates,
} from "./templates.ts"

// uLandGenTemplateBased.pas:9 detail size, set by GenTemplated
let minDistance = 0
let dabDiv = 0

// uLandGenMaze.pas sets the unit variables of uLandGenTemplateBased directly
export function setDetail(md: number, dd: number): void {
  minDistance = md
  dabDiv = dd
}

// applies a coordinate transform to all base points and fill points
function transformPoints(pa: TPixAr, fps: TPoint[], fn: (p: TPoint) => TPoint): void {
  for (let i = 0; i < pa.Count; i++) pa.ar[i] = fn(pa.ar[i] as TPoint)
  for (let i = 0; i < fps.length; i++) fps[i] = fn(fps[i] as TPoint)
}

// uLandGenTemplateBased.pas:15
function SetPoints(Template: TEdgeTemplate, pa: TPixAr, fps: TPoint[]): void {
  const s = landState
  pa.Count = Template.BasePoints.length
  for (let i = 0; i < pa.Count; i++) {
    const bp = Template.BasePoints[i] as TSDL_Rect
    let x = bp.x + GetRandom(bp.w)
    if (x !== NTPX) x += Math.trunc((s.LAND_WIDTH - Template.TemplateWidth) / 2)
    pa.ar[i] = { x, y: bp.y + GetRandom(bp.h) + s.LAND_HEIGHT - Template.TemplateHeight }
  }

  if (Template.canMirror && GetRandom(2) === 0) {
    transformPoints(pa, fps, (p) => (p.x === NTPX ? p : { x: s.LAND_WIDTH - 1 - p.x, y: p.y }))
  }

  // template recycling: pull cavern templates off the floor a bit
  if (!Template.isNegative && s.cTemplateFilter === 4) {
    transformPoints(pa, fps, (p) => ({ x: p.x, y: Math.max(0, p.y - 100) }))
  }

  if (Template.canFlip && GetRandom(2) === 0) {
    transformPoints(pa, fps, (p) => ({ x: p.x, y: s.LAND_HEIGHT - 1 - p.y }))
  }
}

interface TDist {
  distL: number
  distR: number
}

const mapBorderMargin = 40

// uLandGenTemplateBased.pas:127 distances to map borders (note: right border reuses t1 of the left one)
function findPointBorders(mp: TPoint, a: number, b: number): TDist {
  const s = landState
  const dist: TDist = { distL: s.LAND_WIDTH + s.LAND_HEIGHT, distR: 0 }
  dist.distR = dist.distL
  if (a !== 0) {
    // left border
    let iy = (Math.trunc(((s.leftX + mapBorderMargin - mp.x) * b) / a) + mp.y) | 0 // NOSONAR LongInt wrap
    let d = DistanceI(mp.x - s.leftX - mapBorderMargin, mp.y - iy).Round
    const t1 = a * (mp.x - mapBorderMargin) + b * (mp.y - iy)
    if (t1 > 0) dist.distL = d
    else dist.distR = d

    // right border
    iy = (Math.trunc(((s.rightX - mapBorderMargin - mp.x) * b) / a) + mp.y) | 0 // NOSONAR LongInt wrap
    d = DistanceI(mp.x - s.rightX + mapBorderMargin, mp.y - iy).Round
    if (t1 > 0) dist.distR = d
    else dist.distL = d
  }

  if (b !== 0) {
    // top border
    let ix = (Math.trunc(((s.topY + mapBorderMargin - mp.y) * a) / b) + mp.x) | 0 // NOSONAR LongInt wrap
    let d = DistanceI(mp.y - s.topY - mapBorderMargin, mp.x - ix).Round
    const t2 = b * (mp.y - mapBorderMargin) + a * (mp.x - ix)
    if (t2 > 0) dist.distL = Math.min(d, dist.distL)
    else dist.distR = Math.min(d, dist.distR)

    // bottom border
    ix = (Math.trunc(((s.LAND_HEIGHT - mapBorderMargin - mp.y) * a) / b) + mp.x) | 0 // NOSONAR LongInt wrap
    d = DistanceI(mp.y - s.LAND_HEIGHT + mapBorderMargin, mp.x - ix).Round
    if (t2 > 0) dist.distR = Math.min(d, dist.distR)
    else dist.distL = Math.min(d, dist.distL)
  }
  return dist
}

// intersection of the perpendicular through mp with segment (from, to)
function cutDistance(
  from: TPoint,
  to: TPoint,
  mp: TPoint,
  a: number,
  b: number,
): { d: number; side: number } | null {
  const p = to.x - from.x
  const q = to.y - from.y
  const aqpb = a * q - p * b
  if (aqpb === 0) return null
  const iy = Math.trunc((((from.x - mp.x) * b + mp.y * a) * q - from.y * p * b) / aqpb)
  const ix =
    Math.abs(b) > Math.abs(q)
      ? Math.trunc(((iy - mp.y) * a) / b) + mp.x
      : Math.trunc(((iy - from.y) * p) / q) + from.x
  const d = DistanceI(mp.y - iy, mp.x - ix).Round
  const side = b * (mp.y - iy) + a * (mp.x - ix)
  return { d, side }
}

// uLandGenTemplateBased.pas:160 intersection with all other segments
function findPointSegments(
  si: number,
  pa: TPixAr,
  mp: TPoint,
  a: number,
  b: number,
  dist: TDist,
): void {
  let fp = pa.ar[0] as TPoint
  for (let i = 0; i <= pa.Count - 2; i++) {
    const pi = pa.ar[i] as TPoint
    if (pi.x === NTPX) {
      fp = pa.ar[i + 1] as TPoint
      continue
    }
    if (i === si) continue
    let p4 = pa.ar[i + 1] as TPoint
    if (p4.x === NTPX) p4 = fp

    // check if it intersects
    const t1 = (mp.x - pi.x) * b - a * (mp.y - pi.y)
    const t2 = (mp.x - p4.x) * b - a * (mp.y - p4.y)
    if (t1 > 0 === t2 > 0) continue
    const cut = cutDistance(pi, p4, mp, a, b)
    if (cut === null) continue
    if (cut.side > 0) dist.distL = Math.min(cut.d, dist.distL)
    else dist.distR = Math.min(cut.d, dist.distR)
  }
}

// uLandGenTemplateBased.pas:197 intersection with rays through all points, including fill points
function findPointRays(
  si: number,
  fillPointsCount: number,
  pa: TPixAr,
  p1: TPoint,
  p2: TPoint,
  mp: TPoint,
  dist: TDist,
): void {
  const a = p2.y - p1.y
  const b = p1.x - p2.x
  const ray = (from: TPoint, pi: TPoint): void => {
    const cut = cutDistance(from, pi, mp, a, b)
    if (cut === null) return
    if (cut.side > 0) dist.distL = Math.min(cut.d, dist.distL)
    else dist.distR = Math.min(cut.d, dist.distR)
  }
  for (let i = 0; i <= pa.Count + fillPointsCount - 1; i++) {
    if (i === si || i === si + 1) continue
    const pi = pa.ar[i] as TPoint
    if (pi.x === NTPX) continue
    const t1 = (p1.x - pi.x) * b - a * (p1.y - pi.y)
    const t2 = (p2.x - pi.x) * b - a * (p2.y - pi.y)
    if (t1 > 0 === t2 > 0) continue
    ray(p1, pi)
    ray(p2, pi)
  }
}

// uLandGenTemplateBased.pas:85 returns null when the segment cannot be divided (Pascal returns p1)
function FindPoint(si: number, fillPointsCount: number, pa: TPixAr): TPoint | null {
  const s = landState
  const p1 = pa.ar[si] as TPoint
  let p2 = pa.ar[si + 1] as TPoint

  if (p2.x === NTPX) {
    // segment from last to first point: find first point
    let i = si - 2
    while (i >= 0 && (pa.ar[i] as TPoint).x !== NTPX) i--
    p2 = pa.ar[i + 1] as TPoint
  }

  // perpendicular vector
  const a = p2.y - p1.y
  const b = p1.x - p2.x
  const dab = DistanceI(a, b).Round

  // its middle point
  const mp = { x: Math.trunc((p1.x + p2.x) / 2), y: Math.trunc((p1.y + p2.y) / 2) }

  if (
    p1.x === NTPX ||
    dab < minDistance * 3 ||
    mp.x < s.leftX + mapBorderMargin ||
    mp.x > s.rightX - mapBorderMargin ||
    mp.y < s.topY + mapBorderMargin ||
    mp.y > s.LAND_HEIGHT - mapBorderMargin
  ) {
    return null
  }

  const dist = findPointBorders(mp, a, b)
  findPointSegments(si, pa, mp, a, b, dist)
  findPointRays(si, fillPointsCount, pa, p1, p2, mp, dist)

  // don't move new point for more than length of initial segment
  let d = Math.trunc((dab * 100) / dabDiv)
  if (dist.distL > d) dist.distL = d
  if (dist.distR > d) dist.distR = d

  if (dist.distR + dist.distL < minDistance * 2 + 10) {
    // limits are too narrow, just divide
    return { x: mp.x, y: mp.y }
  }
  // select distance within [-distL; distR]
  d = -dist.distL + minDistance + GetRandom(dist.distR + dist.distL - minDistance * 2)
  return { x: mp.x + Math.trunc((a * d) / dab), y: mp.y + Math.trunc((b * d) / dab) }
}

// uLandGenTemplateBased.pas:274
export function DivideEdges(fillPointsCount: number, pa: TPixAr): void {
  let i = 0
  while (i < pa.Count - 1) {
    const newPoint = FindPoint(i, fillPointsCount, pa)
    if (newPoint !== null) {
      // point found, free a slot for it in array, don't forget to move appended fill points
      for (let t = pa.Count + fillPointsCount; t >= i + 2; t--) pa.ar[t] = pa.ar[t - 1] as TPoint
      pa.Count++
      pa.ar[i + 1] = newPoint
      i++
    }
    i++
  }
}

// uLandGenTemplateBased.pas:299
function Distort2(Template: TEdgeTemplate, fps: TPoint[], pa: TPixAr): void {
  // append fill points to ensure distortion won't move them to other side of segment
  for (let i = 0; i < Template.FillPoints.length; i++) {
    pa.ar[pa.Count + i] = { ...(fps[i] as TPoint) }
  }

  // divide while it divides
  let i: number
  do {
    i = pa.Count
    DivideEdges(Template.FillPoints.length, pa)
  } while (i !== pa.Count)

  // make it smooth
  BezierizeEdge(pa, _0_2)
}

// uLandGenTemplateBased.pas:355 cavern: invert land inside the play area, clear the rest
function invertCavern(): void {
  const s = landState
  s.hasBorder = true
  const { Land, LAND_WIDTH, LAND_HEIGHT, topY, leftX, rightX } = s
  for (let y = 0; y < LAND_HEIGHT; y++) {
    for (let x = 0; x < LAND_WIDTH; x++) {
      const idx = y * LAND_WIDTH + x
      if (y < topY || x < leftX || x > rightX) Land[idx] = 0
      else if (Land[idx] === 0) Land[idx] = lfBasic
      else if (Land[idx] === lfBasic) Land[idx] = 0
    }
  }
}

// uLandGenTemplateBased.pas:323
export function GenTemplated(Template: TEdgeTemplate): void {
  const s = landState
  const fps = Template.FillPoints.map((p) => ({ ...p }))
  ResizeLand(Template.TemplateWidth, Template.TemplateHeight)
  s.Land.fill(lfBasic)

  minDistance = Math.trunc((s.cFeatureSize * s.cFeatureSize) / 8) + 10
  dabDiv = GetRandom(21) + 100
  s.MaxHedgehogs = Template.MaxHedgeHogs
  s.hasGirders = Template.hasGirders
  s.playHeight = Template.TemplateHeight
  s.playWidth = Template.TemplateWidth
  s.leftX = Math.trunc((s.LAND_WIDTH - s.playWidth) / 2)
  s.rightX = s.leftX + s.playWidth - 1
  s.topY = s.LAND_HEIGHT - s.playHeight

  const pa: TPixAr = { Count: 0, ar: [] }
  SetPoints(Template, pa, fps)

  Distort2(Template, fps, pa)

  DrawEdge(pa, 0)

  for (const fp of fps) FillLand(fp.x, fp.y, 0, 0)

  DrawEdge(pa, lfBasic)

  // force cavern even if an invertable cavern map is selected with filter 4
  if (
    s.cTemplateFilter === 4 ||
    (Template.canInvert && GetRandom(2) === 0) ||
    (!Template.canInvert && Template.isNegative)
  ) {
    invertCavern()
  }
}

// uLand.pas:359
export function SelectTemplate(): number {
  const s = landState
  // shortcut: rqLowRes (SmallTemplates only) not implemented, see PLAN.md §3.3
  if (s.cTemplateFilter === 0) {
    let l = GetRandom(GroupedTemplatesCount)
    do {
      s.cTemplateFilter++
      l -= TemplateCounts[s.cTemplateFilter] as number
    } while (l >= 0)
  } else GetRandom(1)

  switch (s.cTemplateFilter) {
    case 1:
      return SmallTemplates[GetRandom(TemplateCounts[1] as number)] as number
    case 2:
      return MediumTemplates[GetRandom(TemplateCounts[2] as number)] as number
    case 3:
      return LargeTemplates[GetRandom(TemplateCounts[3] as number)] as number
    case 4:
      return CavernTemplates[GetRandom(TemplateCounts[4] as number)] as number
    case 5:
      return WackyTemplates[GetRandom(TemplateCounts[5] as number)] as number
    default:
      // filter 0 after the loop and filter 6 (Lua templates) are unreachable here
      throw new Error(`SelectTemplate: bad cTemplateFilter ${s.cTemplateFilter}`)
  }
}

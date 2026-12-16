// Port of uLandOutline.pas: edge drawing, flood fill and bezier smoothing for generated land.
import { cMaxEdgePoints } from "../consts.ts"
import {
  Distance,
  DistanceI,
  hwAdd,
  hwDiv,
  type hwFloat,
  hwLt,
  hwMul,
  hwMulI,
  hwRound,
  hwSub,
  int2hwFloat,
  isZero,
} from "../fixed.ts"
import { _0, _1, _1div3 } from "../fixedConsts.ts"
import { DrawLine } from "./graphics.ts"
import { landState } from "./land.ts"
import { NTPX, type TPoint } from "./templates.ts"

// uLandOutline.pas:7
export interface TPixAr {
  Count: number
  ar: TPoint[]
}

// uLandOutline.pas:12
export function DrawEdge(pa: TPixAr, value: number): void {
  let i = 0
  while (i < pa.Count - 1) {
    const next = pa.ar[i + 1] as TPoint
    if (next.x === NTPX) i += 2
    else {
      const cur = pa.ar[i] as TPoint
      DrawLine(cur.x, cur.y, next.x, next.y, value)
      i++
    }
  }
}

// uLandOutline.pas:21 flood fill stack (Pascal array[0..8192] of xl,xr,y,dir)
const stack = {
  Count: 0,
  xl: new Int32Array(8193),
  xr: new Int32Array(8193),
  y: new Int32Array(8193),
  dir: new Int32Array(8193),
}

// uLandOutline.pas:29
function Push(_xl: number, _xr: number, _y: number, _dir: number): void {
  if (stack.Count > 8192) throw new Error("FillLand: stack overflow")
  const y = _y + _dir
  if (y < 0 || y >= landState.LAND_HEIGHT) return
  stack.xl[stack.Count] = _xl
  stack.xr[stack.Count] = _xr
  stack.y[stack.Count] = y
  stack.dir[stack.Count] = _dir
  stack.Count++
}

// uLandOutline.pas:69/71 expand the span to the region limits on both sides
function expandSpan(
  row: number,
  left: number,
  right: number,
  border: number,
  value: number,
): [number, number] {
  const { Land, LAND_WIDTH } = landState
  let xl = left
  let xr = right
  while (xl > 0 && (Land[row + xl] as number) !== border && (Land[row + xl] as number) !== value)
    xl--
  while (
    xr < LAND_WIDTH - 1 &&
    (Land[row + xr] as number) !== border &&
    (Land[row + xr] as number) !== value
  )
    xr++
  return [xl, xr]
}

// uLandOutline.pas:73 fill every span of the row and push the neighbouring rows
function fillSpans(
  row: number,
  left: number,
  xr: number,
  y: number,
  dir: number,
  border: number,
  value: number,
): void {
  const { Land } = landState
  let xl = left
  while (xl < xr) {
    while (
      xl <= xr &&
      ((Land[row + xl] as number) === border || (Land[row + xl] as number) === value)
    )
      xl++
    const x = xl
    while (
      xl <= xr &&
      (Land[row + xl] as number) !== border &&
      (Land[row + xl] as number) !== value
    ) {
      Land[row + xl] = value
      xl++
    }
    if (x < xl) {
      Push(x, xl - 1, y, dir)
      Push(x, xl - 1, y, -dir)
    }
  }
}

// uLandOutline.pas:57
export function FillLand(x: number, y: number, border: number, value: number): void {
  stack.Count = 0
  // clamped: a seed at x = 0 must not reach into the previous row
  const xl = Math.max(x - 1, 0)
  const xr = x
  Push(xl, xr, y, -1)
  Push(xl, xr, y, 1)
  const w = landState.LAND_WIDTH
  while (stack.Count > 0) {
    stack.Count--
    const dir = stack.dir[stack.Count] as number
    const row = (stack.y[stack.Count] as number) * w
    const span = expandSpan(
      row,
      stack.xl[stack.Count] as number,
      stack.xr[stack.Count] as number,
      border,
      value,
    )
    fillSpans(row, span[0], span[1], stack.y[stack.Count] as number, dir, border, value)
  }
}

// uLandOutline.pas:108
function Vector(p1: TPoint, p2: TPoint, p3: TPoint): [hwFloat, hwFloat] {
  let Vx = int2hwFloat(p1.x - p3.x)
  let Vy = int2hwFloat(p1.y - p3.y)
  const d2 = Distance(Vx, Vy)
  if (isZero(d2)) {
    Vx = _0
    Vy = _0
  } else {
    let d = DistanceI(p2.x - p1.x, p2.y - p1.y)
    const d1 = DistanceI(p2.x - p3.x, p2.y - p3.y)
    if (hwLt(d1, d)) d = d1
    if (hwLt(d2, d)) d = d2
    const k = hwDiv(hwMul(d, _1div3), d2)
    Vx = hwMul(Vx, k)
    Vy = hwMul(Vy, k)
  }
  return [Vx, Vy]
}

// uLandOutline.pas:138
function AddLoopPoints(
  pa: TPixAr,
  opa: TPixAr,
  StartI: number,
  EndI: number,
  Delta: hwFloat,
): void {
  if (pa.Count < cMaxEdgePoints - 2) {
    let pi = EndI
    let i = StartI
    let ni = StartI + 1
    let [NVx, NVy] = Vector(opa.ar[pi] as TPoint, opa.ar[i] as TPoint, opa.ar[ni] as TPoint)
    do {
      i = ni
      pi++
      if (pi > EndI) pi = StartI
      ni++
      if (ni > EndI) ni = StartI
      const PVx = NVx
      const PVy = NVy
      ;[NVx, NVy] = Vector(opa.ar[pi] as TPoint, opa.ar[i] as TPoint, opa.ar[ni] as TPoint)

      const x1 = (opa.ar[pi] as TPoint).x
      const y1 = (opa.ar[pi] as TPoint).y
      const x2 = (opa.ar[i] as TPoint).x
      const y2 = (opa.ar[i] as TPoint).y

      const cx1 = hwSub(int2hwFloat(x1), PVx)
      const cy1 = hwSub(int2hwFloat(y1), PVy)
      const cx2 = hwAdd(int2hwFloat(x2), NVx)
      const cy2 = hwAdd(int2hwFloat(y2), NVy)
      let t = _0
      while (t.Round === 0 && pa.Count < cMaxEdgePoints - 2) {
        const tsq = hwMul(t, t)
        const tcb = hwMul(tsq, t)
        const r1 = hwSub(hwAdd(hwSub(_1, hwMulI(t, 3)), hwMulI(tsq, 3)), tcb)
        const r2 = hwAdd(hwSub(hwMulI(t, 3), hwMulI(tsq, 6)), hwMulI(tcb, 3))
        const r3 = hwSub(hwMulI(tsq, 3), hwMulI(tcb, 3))
        const X = hwRound(
          hwAdd(hwAdd(hwAdd(hwMulI(r1, x1), hwMul(r2, cx1)), hwMul(r3, cx2)), hwMulI(tcb, x2)),
        )
        const Y = hwRound(
          hwAdd(hwAdd(hwAdd(hwMulI(r1, y1), hwMul(r2, cy1)), hwMul(r3, cy2)), hwMulI(tcb, y2)),
        )
        t = hwAdd(t, Delta)
        pa.ar[pa.Count] = { x: X, y: Y }
        pa.Count++
      }
    } while (i !== StartI)
  }

  pa.ar[pa.Count] = { ...(opa.ar[StartI] as TPoint) }
  pa.Count++
}

// uLandOutline.pas:198
export function BezierizeEdge(pa: TPixAr, Delta: hwFloat): void {
  const opa: TPixAr = { Count: pa.Count, ar: pa.ar.slice() }
  pa.Count = 0
  let i = 0
  let StartLoop = 0
  while (i < opa.Count && pa.Count < cMaxEdgePoints - 1) {
    if ((opa.ar[i + 1] as TPoint).x === NTPX) {
      AddLoopPoints(pa, opa, StartLoop, i, Delta)
      i += 2
      StartLoop = i
      pa.ar[pa.Count] = { x: NTPX, y: 0 }
      pa.Count++
    } else i++
  }
}

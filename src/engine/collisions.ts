// Port of uCollisions.pas: gear collision index (cinfos), Land mask tests, kicks, slopes.
import {
  gstCollision,
  gstFrozen,
  gstHHJumping,
  gstMoving,
  gstNotKickable,
  gsttmpFlag,
  lfAll,
  lfLandMask,
  lfNotCurHogCrate,
} from "./consts.ts"
import {
  Distance,
  hw,
  hwAbs,
  hwAdd,
  hwDiv,
  hwDivI,
  type hwFloat,
  hwFloat2Float,
  hwGt,
  hwLt,
  hwMul,
  hwMulI,
  hwRound,
  hwSqr,
  hwSqrt,
  hwSub,
  int2hwFloat,
} from "./fixed.ts"
import { _0, _0_4, _0_5, _0_995, _1, _1_5, cHHKick } from "./fixedConsts.ts"
import type { TGear } from "./gears/gear.ts"
import { ChangeRoundInLand } from "./land/graphics.ts"
import { landState } from "./land/land.ts"
import { TGearType, TWorldEdge } from "./types.ts"
import { vars } from "./variables.ts"

const cMaxGearHitOrderInd = 1023
const cMaxGearProximityCacheInd = 1023
const MAXRECTSINDEX = 1023

// uCollisions.pas:31
export interface TGearArray {
  ar: TGear[]
  cX: number[]
  cY: number[]
  Count: number
}

interface TCollisionEntry {
  X: number
  Y: number
  Radius: number
  cGear: TGear
}

let Count = 0
const cinfos: TCollisionEntry[] = []
const ga: TGearArray = { ar: [], cX: [], cY: [], Count: 0 }
const ordera = { ar: [] as TGear[], order: [] as number[], Count: 0 }
const proximitya = { ar: [] as TGear[], Count: 0 }

const sqr = (x: number): number => x * x

// uCollisions.pas:1088 initModule
export function initCollisions(): void {
  Count = 0
  cinfos.length = 0
  ga.Count = 0
  ga.ar.length = 0
  ordera.Count = 0
  ordera.ar.length = 0
  proximitya.Count = 0
  proximitya.ar.length = 0
}

const isCurrentOrCase = (Gear: TGear): boolean =>
  (vars.CurrentHedgehog !== null && Gear === vars.CurrentHedgehog.Gear) ||
  (Gear.Kind === TGearType.gtCase && (Gear.State & gstFrozen) === 0)

// uCollisions.pas:116
export function AddCI(Gear: TGear): void {
  if (
    Gear.CollisionIndex >= 0 ||
    Count > MAXRECTSINDEX ||
    (Count > MAXRECTSINDEX - 200 &&
      (Gear.Kind === TGearType.gtMine ||
        Gear.Kind === TGearType.gtSMine ||
        Gear.Kind === TGearType.gtKnife))
  ) {
    return
  }
  const e: TCollisionEntry = {
    X: hwRound(Gear.X),
    Y: hwRound(Gear.Y),
    Radius: Gear.Radius,
    cGear: Gear,
  }
  ChangeRoundInLand(
    e.X,
    e.Y,
    e.Radius - 1,
    true,
    isCurrentOrCase(Gear),
    Gear.Kind === TGearType.gtHedgehog,
  )
  cinfos[Count] = e
  Gear.CollisionIndex = Count
  Count++
}

// uCollisions.pas:133
export function DeleteCI(Gear: TGear): void {
  if (Gear.CollisionIndex < 0) return
  const e = cinfos[Gear.CollisionIndex] as TCollisionEntry
  ChangeRoundInLand(
    e.X,
    e.Y,
    e.Radius - 1,
    false,
    isCurrentOrCase(Gear),
    Gear.Kind === TGearType.gtHedgehog,
  )
  const last = cinfos[Count - 1] as TCollisionEntry
  cinfos[Gear.CollisionIndex] = last
  last.cGear.CollisionIndex = Gear.CollisionIndex
  Gear.CollisionIndex = -1
  Count--
}

// uCollisions.pas:146
export function CheckCoordInWater(X: number, Y: number): boolean {
  const s = landState
  return Y > s.cWaterLine || (s.WorldEdge === TWorldEdge.weSea && (X < s.leftX || X > s.rightX))
}

function pushGa(g: TGear, x: number, y: number): void {
  ga.ar[ga.Count] = g
  ga.cX[ga.Count] = x
  ga.cY[ga.Count] = y
  ga.Count++
}

// uCollisions.pas:152
export function CheckGearsCollision(Gear: TGear): TGearArray {
  ga.Count = 0
  if (Count === 0) return ga
  const mx = hwRound(Gear.X)
  const my = hwRound(Gear.Y)
  const tr = Gear.Radius + 2
  for (let i = 0; i < Count; i++) {
    const c = cinfos[i] as TCollisionEntry
    if (Gear !== c.cGear && sqr(mx - c.X) + sqr(my - c.Y) <= sqr(c.Radius + tr))
      pushGa(c.cGear, mx, my)
  }
  return ga
}

// uCollisions.pas:177
export function CheckAllGearsCollision(SourceGear: TGear): TGearArray {
  ga.Count = 0
  const mx = hwRound(SourceGear.X)
  const my = hwRound(SourceGear.Y)
  const tr = SourceGear.Radius + 2
  for (let g = vars.GearsList; g !== null; g = g.NextGear) {
    if (g !== SourceGear && sqr(mx - hwRound(g.X)) + sqr(my - hwRound(g.Y)) <= sqr(g.Radius + tr))
      pushGa(g, mx, my)
  }
  return ga
}

// uCollisions.pas:205 (cX/cY use Pascal extended floats: visual only)
function LineCollisionTest /* NOSONAR */(
  oX: hwFloat,
  oY: hwFloat,
  dirX: hwFloat,
  dirY: hwFloat,
  dirNormSqr: hwFloat,
  dirNormBound: hwFloat,
  width: number,
  Gear: TGear,
): { cX: number; cY: number } | null {
  const toCenterX = hwSub(oX, Gear.X)
  const toCenterY = hwSub(oY, Gear.Y)
  const r = int2hwFloat(Gear.Radius + width + 2)
  if (hwGt(hwAdd(hwAbs(toCenterX), hwAbs(toCenterY)), hwAdd(dirNormBound, r))) return null
  const b = hwAdd(hwMul(dirX, toCenterX), hwMul(dirY, toCenterY))
  const c = hwSub(hwAdd(hwSqr(toCenterX), hwSqr(toCenterY)), hwSqr(r))
  if (hwGt(b, _0) && hwGt(c, _0)) return null
  const desc = hwSub(hwSqr(b), hwMul(dirNormSqr, c))
  if (desc.isNegative) return null
  let t = hwSub(hw(!b.isNegative, b.Round, b.Frac), hwSqrt(desc))
  if (t.isNegative) t = _0
  if (!hwLt(t, dirNormSqr)) return null
  const realT = hwFloat2Float(t) / hwFloat2Float(dirNormSqr)
  return {
    cX: Math.round(hwFloat2Float(oX) + realT * hwFloat2Float(dirX)),
    cY: Math.round(hwFloat2Float(oY) + realT * hwFloat2Float(dirY)),
  }
}

function lineDir(oX: hwFloat, oY: hwFloat, tX: hwFloat, tY: hwFloat) {
  const dirX = hwSub(tX, oX)
  const dirY = hwSub(tY, oY)
  return {
    dirX,
    dirY,
    dirNormBound: hwMul(_1_5, hwAdd(hwAbs(dirX), hwAbs(dirY))),
    dirNormSqr: hwAdd(hwSqr(dirX), hwSqr(dirY)),
  }
}

// uCollisions.pas:238
export function CheckGearsLineCollision(
  Gear: TGear,
  oX: hwFloat,
  oY: hwFloat,
  tX: hwFloat,
  tY: hwFloat,
): TGearArray {
  ga.Count = 0
  if (Count === 0) return ga
  const d = lineDir(oX, oY, tX, tY)
  if (d.dirNormSqr.isNegative) return ga
  for (let i = 0; i < Count; i++) {
    const c = cinfos[i] as TCollisionEntry
    if (Gear === c.cGear) continue
    const test = LineCollisionTest(
      oX,
      oY,
      d.dirX,
      d.dirY,
      d.dirNormSqr,
      d.dirNormBound,
      Gear.Radius,
      c.cGear,
    )
    if (test) pushGa(c.cGear, test.cX, test.cY)
  }
  return ga
}

// uCollisions.pas:267
export function CheckAllGearsLineCollision(
  SourceGear: TGear,
  oX: hwFloat,
  oY: hwFloat,
  tX: hwFloat,
  tY: hwFloat,
): TGearArray {
  ga.Count = 0
  const d = lineDir(oX, oY, tX, tY)
  if (d.dirNormSqr.isNegative) return ga
  for (let g = vars.GearsList; g !== null; g = g.NextGear) {
    if (SourceGear === g) continue
    const test = LineCollisionTest(
      oX,
      oY,
      d.dirX,
      d.dirY,
      d.dirNormSqr,
      d.dirNormBound,
      SourceGear.Radius,
      g,
    )
    if (test) pushGa(g, test.cX, test.cY)
  }
  return ga
}

// uCollisions.pas:298
export function CheckCacheCollision(SourceGear: TGear): TGearArray {
  ga.Count = 0
  const mx = hwRound(SourceGear.X)
  const my = hwRound(SourceGear.Y)
  const tr = SourceGear.Radius + 2
  for (let i = 0; i < proximitya.Count; i++) {
    const g = proximitya.ar[i] as TGear
    if (sqr(mx - hwRound(g.X)) + sqr(my - hwRound(g.Y)) <= sqr(g.Radius + tr)) pushGa(g, mx, my)
  }
  return ga
}

// uCollisions.pas:324
export function UpdateHitOrder(Gear: TGear, Order: number): boolean {
  for (let i = 0; i < ordera.Count; i++) {
    if (ordera.ar[i] === Gear) {
      const prev = ordera.order[i] as number
      ordera.order[i] = Math.max(prev, Order)
      return Order > prev
    }
  }
  if (ordera.Count > cMaxGearHitOrderInd) return false
  ordera.ar[ordera.Count] = Gear
  ordera.order[ordera.Count] = Order
  ordera.Count++
  return true
}

// uCollisions.pas:345 (Pascal loop bound is re-read each iteration; Count shrinks while i advances)
export function ClearHitOrderLeq(MinOrder: number): void {
  let freeIndex = 0
  let i = 0
  while (i < ordera.Count) {
    if ((ordera.order[i] as number) <= MinOrder) ordera.Count--
    else {
      if (freeIndex < i) {
        ordera.ar[freeIndex] = ordera.ar[i] as TGear
        ordera.order[freeIndex] = ordera.order[i] as number
      }
      freeIndex++
    }
    i++
  }
}

// uCollisions.pas:368
export function ClearHitOrder(): void {
  ordera.Count = 0
}

// uCollisions.pas:373
export function RefillProximityCache(SourceGear: TGear, radius: number): void {
  proximitya.Count = 0
  const cx = hwRound(SourceGear.X)
  const cy = hwRound(SourceGear.Y)
  for (
    let g = vars.GearsList;
    g !== null && proximitya.Count <= cMaxGearProximityCacheInd;
    g = g.NextGear
  ) {
    const dx = Math.abs(hwRound(g.X) - cx)
    const dy = Math.abs(hwRound(g.Y) - cy)
    const r = radius + g.Radius + 2
    if (g !== SourceGear && Math.max(dx, dy) <= r && sqr(dx) + sqr(dy) <= sqr(r)) {
      proximitya.ar[proximitya.Count] = g
      proximitya.Count++
    }
  }
}

// uCollisions.pas:395
export function RemoveFromProximityCache(Gear: TGear): void {
  let i = 0
  while (i < proximitya.Count) {
    if (proximitya.ar[i] === Gear) {
      proximitya.ar[i] = proximitya.ar[proximitya.Count - 1] as TGear
      proximitya.Count--
    } else i++
  }
}

// uCollisions.pas:411
export function ClearProximityCache(): void {
  proximitya.Count = 0
}

const land = (y: number, x: number): number =>
  landState.Land[y * landState.LAND_WIDTH + x] as number
const inW = (x: number): boolean => (x & landState.LAND_WIDTH_MASK) === 0
const inH = (y: number): boolean => (y & landState.LAND_HEIGHT_MASK) === 0

// uCollisions.pas:418 special case: release lfNotCurHogCrate once the gear left its hog
function releaseCurHogMask(Gear: TGear, axisX: boolean): void {
  const hg = Gear.Hedgehog?.Gear
  if (Gear.CollisionMask !== lfNotCurHogCrate || Gear.Kind === TGearType.gtHedgehog || !hg) return
  const hc = hwRound(axisX ? hg.X : hg.Y)
  const gc = hwRound(axisX ? Gear.X : Gear.Y)
  if (hc + hg.Radius + 16 < gc - Gear.Radius || hc - hg.Radius - 16 > gc + Gear.Radius)
    Gear.CollisionMask = lfAll
}

// vertical scan at column x over the gear's height; mode: 0 any masked bit, 1 land bits only
function scanColumn(Gear: TGear, x: number, landOnly: boolean): number {
  if (!inW(x)) return 0
  let y = hwRound(Gear.Y) - Gear.Radius + 1
  const i = y + Gear.Radius * 2 - 2
  do {
    if (inH(y)) {
      const v = land(y, x) & Gear.CollisionMask
      if (landOnly ? (v & lfLandMask) !== 0 : v !== 0) return v
    }
    y++
  } while (y <= i)
  return 0
}

function scanRow(Gear: TGear, y: number, landOnly: boolean): number {
  if (!inH(y)) return 0
  let x = hwRound(Gear.X) - Gear.Radius + 1
  const i = x + Gear.Radius * 2 - 2
  do {
    if (inW(x)) {
      const v = land(y, x) & Gear.CollisionMask
      if (landOnly ? (v & lfLandMask) !== 0 : v !== 0) return v
    }
    x++
  } while (x <= i)
  return 0
}

const edgeX = (Gear: TGear, Dir: number): number =>
  hwRound(Gear.X) + (Dir < 0 ? -Gear.Radius : Gear.Radius)
const edgeY = (Gear: TGear, Dir: number): number =>
  hwRound(Gear.Y) + (Dir < 0 ? -Gear.Radius : Gear.Radius)

// uCollisions.pas:418
export function TestCollisionXwithGear(Gear: TGear, Dir: number): number {
  releaseCurHogMask(Gear, true)
  return scanColumn(Gear, edgeX(Gear, Dir), false)
}

// uCollisions.pas:446
export function TestCollisionYwithGear(Gear: TGear, Dir: number): number {
  releaseCurHogMask(Gear, false)
  return scanRow(Gear, edgeY(Gear, Dir), false)
}

// masked Land/gear value at one scan position, null when out of bounds or empty
function kickPixelAt(Gear: TGear, fixed: number, v0: number, horizontal: boolean): number | null {
  const ok = horizontal ? inW(v0) : inH(v0)
  if (!ok) return null
  const raw = horizontal ? land(fixed, v0) : land(v0, fixed)
  // XKick tests the masked value, YKick the raw value for "is anything here"
  if ((horizontal ? raw : raw & Gear.CollisionMask) === 0) return null
  return raw & Gear.CollisionMask
}

// first land pixel wins, otherwise the last gear pixel (TestCollisionXKick/YKick scan)
function kickScan(Gear: TGear, fixed: number, horizontal: boolean): number {
  let pixel = 0
  const fixedOk = horizontal ? inH(fixed) : inW(fixed)
  if (!fixedOk) return 0
  let v0 = hwRound(horizontal ? Gear.X : Gear.Y) - Gear.Radius + 1
  const i = v0 + Gear.Radius * 2 - 2
  do {
    const v = kickPixelAt(Gear, fixed, v0, horizontal)
    if (v !== null) {
      if ((v & lfLandMask) !== 0) return -1 - v
      pixel = v
    }
    v0++
  } while (v0 <= i)
  return pixel
}

function kickGear(cGear: TGear, dX: hwFloat, dY: hwFloat): void {
  cGear.dX = dX
  cGear.dY = dY
  cGear.State |= gstMoving
  if (cGear.Kind === TGearType.gtKnife) cGear.State &= ~gstCollision
  cGear.Active = true
  DeleteCI(cGear)
}

// uCollisions.pas:474
export function TestCollisionXKick(Gear: TGear, Dir: number): number {
  const scan = kickScan(Gear, edgeX(Gear, Dir), false)
  if (scan < 0) return -1 - scan
  const pixel = scan
  if (pixel === 0) return 0
  if (hwLt(hwAbs(Gear.dX), cHHKick)) return pixel
  if ((Gear.State & gstHHJumping) !== 0 && hwLt(hwAbs(Gear.dX), _0_4)) return pixel
  const mx = hwRound(Gear.X)
  const my = hwRound(Gear.Y)
  for (let i = 0; i < Count; i++) {
    const c = cinfos[i] as TCollisionEntry
    const k = c.cGear
    const kickable =
      (([TGearType.gtHedgehog, TGearType.gtMine, TGearType.gtKnife] as TGearType[]).includes(
        k.Kind,
      ) &&
        (Gear.State & gstNotKickable) === 0) ||
      (k.Kind === TGearType.gtExplosives && (k.State & gsttmpFlag) !== 0)
    if (
      Gear !== k &&
      mx > c.X !== Dir > 0 &&
      kickable &&
      sqr(mx - c.X) + sqr(my - c.Y) <= sqr(c.Radius + Gear.Radius + 2)
    ) {
      kickGear(k, Gear.dX, hwMul(Gear.dY, _0_5))
      return 0
    }
  }
  return pixel
}

// uCollisions.pas:546
export function TestCollisionYKick(Gear: TGear, Dir: number): number {
  const scan = kickScan(Gear, edgeY(Gear, Dir), true)
  if (scan < 0) return -1 - scan
  const pixel = scan
  if (pixel === 0) return 0
  if (hwLt(hwAbs(Gear.dY), cHHKick)) return pixel
  if ((Gear.State & gstHHJumping) !== 0 && !Gear.dY.isNegative && hwLt(Gear.dY, _0_4)) return pixel
  const mx = hwRound(Gear.X)
  const my = hwRound(Gear.Y)
  const myr = my + Gear.Radius
  for (let i = 0; i < Count; i++) {
    const c = cinfos[i] as TCollisionEntry
    const k = c.cGear
    if (
      Gear !== k &&
      myr > c.Y !== Dir > 0 &&
      (Gear.State & gstNotKickable) === 0 &&
      (
        [
          TGearType.gtHedgehog,
          TGearType.gtMine,
          TGearType.gtKnife,
          TGearType.gtExplosives,
        ] as TGearType[]
      ).includes(k.Kind) &&
      sqr(mx - c.X) + sqr(my - c.Y) <= sqr(c.Radius + Gear.Radius + 2)
    ) {
      const dX =
        k.Kind !== TGearType.gtExplosives || (k.State & gsttmpFlag) !== 0
          ? hwMul(Gear.dX, _0_5)
          : k.dX
      kickGear(k, dX, Gear.dY)
      return 0
    }
  }
  return pixel
}

// uCollisions.pas:621
export function TestCollisionXwithXYShift(
  Gear: TGear,
  ShiftX: hwFloat,
  ShiftY: number,
  Dir: number,
  withGear = true,
): number {
  const ox = Gear.X
  const oy = Gear.Y
  Gear.X = hwAdd(ox, ShiftX)
  Gear.Y = hwAdd(oy, int2hwFloat(ShiftY))
  const r = withGear ? TestCollisionXwithGear(Gear, Dir) : TestCollisionX(Gear, Dir)
  Gear.X = hwSub(Gear.X, ShiftX)
  Gear.Y = hwSub(Gear.Y, int2hwFloat(ShiftY))
  return r
}

// uCollisions.pas:633
export function TestCollisionX(Gear: TGear, Dir: number): number {
  return scanColumn(Gear, edgeX(Gear, Dir), true)
}

// uCollisions.pas:656
export function TestCollisionY(Gear: TGear, Dir: number): number {
  return scanRow(Gear, edgeY(Gear, Dir), true)
}

// uCollisions.pas:684
export function TestCollisionYwithXYShift(
  Gear: TGear,
  ShiftX: number,
  ShiftY: number,
  Dir: number,
  withGear = true,
): number {
  Gear.X = hwAdd(Gear.X, int2hwFloat(ShiftX))
  Gear.Y = hwAdd(Gear.Y, int2hwFloat(ShiftY))
  const r = withGear ? TestCollisionYwithGear(Gear, Dir) : TestCollisionY(Gear, Dir)
  Gear.X = hwSub(Gear.X, int2hwFloat(ShiftX))
  Gear.Y = hwSub(Gear.Y, int2hwFloat(ShiftY))
  return r
}

// uCollisions.pas:699
export function TestRectangleForObstacle(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  landOnly: boolean,
): boolean {
  const TestWord = landOnly ? 255 : 0
  const [lx, hx] = x1 > x2 ? [x2, x1] : [x1, x2]
  const [ly, hy] = y1 > y2 ? [y2, y1] : [y1, y2]
  if (landState.hasBorder && (ly < 0 || lx < 0 || hx > landState.LAND_WIDTH)) return true
  for (let y = ly; y <= hy; y++) {
    for (let x = lx; x <= hx; x++) if (inH(y) && inW(x) && land(y, x) > TestWord) return true
  }
  return false
}

const isColl = (x: number, y: number, TestWord: number): boolean =>
  inH(y) && inW(x) && land(y, x) > TestWord

// next offset clockwise around a pixel (CalcSlopeTangent)
function nextOffset(mx: number, my: number): [number, number] {
  if (mx === -1 && my !== -1) return [mx, my - 1]
  if (my === -1 && mx !== 1) return [mx + 1, my]
  if (mx === 1 && my !== 1) return [mx, my + 1]
  return [mx - 1, my]
}

// crawl one step along the edge from (px,py), trying offsets j = from..to (step ±1)
function crawl(
  px: number,
  py: number,
  offset: number[][],
  from: number,
  to: number,
  TestWord: number,
): [number, number] {
  const step = from <= to ? 1 : -1
  for (let j = from; step > 0 ? j <= to : j >= to; j += step) {
    const o = offset[j % 8] as number[]
    for (let k = 3; k >= 1; k--) {
      const tx = px + k * (o[0] as number)
      const ty = py + k * (o[1] as number)
      if (isColl(tx, ty, TestWord)) return [tx, ty]
    }
  }
  return [px, py]
}

// Pascal tmpx/tmpy are LongWord: negative coords wrap and fail the mask test like here
function slopeHit(
  cx: number,
  cy: number,
  k: number,
  mx: number,
  my: number,
  TestWord: number,
): boolean {
  return isColl(cx + k * mx, cy + k * my, TestWord)
}

function slopeOffsets(
  collisionX: number,
  collisionY: number,
  mx0: number,
  my0: number,
  TestWord: number,
): { offset: number[][]; li: number; ri: number } {
  let mx = mx0
  let my = my0
  let li = -1
  let ri = -1
  const offset: number[][] = []
  for (let i = 0; i <= 7; i++) {
    offset[i] = [mx, my]
    for (let k = 4; k >= 1; k--) {
      if (slopeHit(collisionX, collisionY, k, mx, my, TestWord) && i !== 0) {
        if (ri === -1) {
          ri = i
        } else {
          li = i
        }
      }
    }
    if (i === 7) break
    ;[mx, my] = nextOffset(mx, my) // NOSONAR
  }
  return { offset, li, ri }
}

// uCollisions.pas:742 returns [dx, dy] or null (Pascal: boolean + var params)
export function CalcSlopeTangent(
  Gear: TGear,
  collisionX: number,
  collisionY: number,
  TestWord: number,
): [number, number] | null {
  let dx = Gear.dX
  let dy = Gear.dY
  // QWordValue compare ignores sign
  if (hwGt(hwAbs(dx), _0_995) || hwGt(hwAbs(dy), _0_995)) {
    const s = hwDiv(_0_995, Distance(dx, dy))
    dx = hwMul(s, dx)
    dy = hwMul(s, dy)
  }
  const mx = hwRound(hwSub(Gear.X, dx)) - hwRound(Gear.X)
  const my = hwRound(hwSub(Gear.Y, dy)) - hwRound(Gear.Y)
  const { offset, li, ri } = slopeOffsets(collisionX, collisionY, mx, my, TestWord)
  let ldx = collisionX
  let ldy = collisionY
  let rdx = collisionX
  let rdy = collisionY
  for (let i = 0; i <= 8; i++) {
    ;[ldx, ldy] = crawl(ldx, ldy, offset, 8 + li + 1, 8 + li - 1, TestWord)
    ;[rdx, rdy] = crawl(rdx, rdy, offset, 8 + ri - 1, 8 + ri + 1, TestWord)
  }
  ldx = rdx - ldx
  ldy = rdy - ldy
  if (ldx === 0 && ldy === 0) return null
  return [ldx, ldy]
}

// slope from tangent: sdy / (|sdx| + |sdy|), negative if sdx*sdy < 0
function slopeOf(sdx: number, sdy: number): hwFloat {
  const r = hwDivI(int2hwFloat(sdy), Math.abs(sdx) + Math.abs(sdy))
  return hw(sdx * sdy < 0, r.Round, r.Frac)
}

// probe Gear with a temporary direction, restoring dX/dY afterwards
function probeTangent(
  Gear: TGear,
  dX: hwFloat,
  dY: hwFloat,
  cx: number,
  cy: number,
  TestWord: number,
): [number, number] | null {
  const odx = Gear.dX
  const ody = Gear.dY
  Gear.dX = dX
  Gear.dY = dY
  const r = CalcSlopeTangent(Gear, cx, cy, TestWord)
  Gear.dX = odx
  Gear.dY = ody
  return r
}

// nearest colliding pixel to center along a line; mask: Land bits to test
function nearestColl(
  fixed: number,
  from: number,
  len: number,
  center: number,
  vertical: boolean,
  mask: number,
): number | null {
  const fixedOk = vertical ? inW(fixed) : inH(fixed)
  if (!fixedOk) return null
  let best: number | null = null
  for (let v = from; v <= from + len; v++) {
    const ok = vertical ? inH(v) : inW(v)
    if (!ok) continue
    const val = vertical ? land(v, fixed) : land(fixed, v)
    if ((val & mask) !== 0 && (best === null || Math.abs(v - center) < Math.abs(best - center)))
      best = v
  }
  return best
}

// uCollisions.pas:931
export function CalcSlopeNearGear(Gear: TGear, dirX: number, dirY: number): hwFloat {
  const r2 = Gear.Radius * 2 - 2
  let tangent: [number, number] | null = null
  if (dirY === 0) {
    const x = hwRound(Gear.X) + Gear.Radius * dirX
    const gy = hwRound(Gear.Y)
    const collY = nearestColl(x, gy - Gear.Radius + 1, r2, gy, true, 0xff_ff)
    if (collY === null) return _0
    tangent = probeTangent(Gear, hwMulI(_1, dirX), hw(collY >= gy, 0, 0), x, collY, 0)
  } else {
    const y = hwRound(Gear.Y) + Gear.Radius * dirY
    const gx = hwRound(Gear.X)
    const collX = nearestColl(y, gx - Gear.Radius + 1, r2, gx, false, 0xff_ff)
    if (collX === null) return _0
    tangent = probeTangent(Gear, hw(collX >= gx, 0, 0), hwMulI(_1, dirY), collX, y, 0)
  }
  if (tangent && (tangent[0] !== 0 || tangent[1] !== 0)) return slopeOf(tangent[0], tangent[1])
  return _0
}

// uCollisions.pas:1028
export function CalcSlopeBelowGear(Gear: TGear): hwFloat {
  const y = hwRound(Gear.Y) + Gear.Radius
  const gx = hwRound(Gear.X)
  const collX = nearestColl(y, gx - Gear.Radius + 1, Gear.Radius * 2 - 2, gx, false, lfLandMask)
  if (collX === null) return _0
  const t = probeTangent(Gear, hw(collX >= gx, 0, 0), _1, collX, y, 255)
  if (t && t[0] !== 0 && t[1] !== 0) return slopeOf(t[0], t[1])
  return _0
}

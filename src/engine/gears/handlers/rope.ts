// Port of uGearsHandlersRope.pas: ninja rope (shoot, attach, swing, wrap around land, release).
import { ApplyAmmoChanges, ApplyAngleBounds, GetAmmoEntry, OnUsedAmmo } from "../../ammos.ts"
import {
  DeleteCI,
  TestCollisionXwithGear,
  TestCollisionXwithXYShift,
  TestCollisionYwithGear,
  TestCollisionYwithXYShift,
} from "../../collisions.ts"
import {
  ammoprop_AltUse,
  gfMoreWind,
  gmAttack,
  gmDown,
  gmLeft,
  gmLJump,
  gmRight,
  gmUp,
  gstAttacked,
  gstAttacking,
  gstCollision,
  gstHHDriven,
  gstHHHJump,
  gstHHJumping,
  gstMoving,
  gsttmpFlag,
  gstWinner,
  lfAllObjMask,
  lfLandMask,
  lfNotCurHogCrate,
  MAXROPEPOINTS,
} from "../../consts.ts"
import { PlaySound } from "../../events.ts"
import {
  AngleCos,
  AngleSin,
  Distance,
  hw,
  hwAbs,
  hwAdd,
  hwDiv,
  type hwFloat,
  hwFloat2Float,
  hwGt,
  hwLt,
  hwMul,
  hwMulI,
  hwNeg,
  hwRound,
  hwSign,
  hwSqr,
  hwSqrt,
  hwSub,
  int2hwFloat,
  isZero,
  SignAs,
} from "../../fixed.ts"
import {
  _0,
  _0_6,
  _0_8,
  _0_39,
  _0_001,
  _0_0032,
  _1,
  _1_2,
  _2,
  _3,
  _3_2,
  _4_5,
  _5,
  _10,
  _20,
  _30,
  _10000,
  cLittle,
} from "../../fixedConsts.ts"
import { landState } from "../../land/land.ts"
import { TAmmoType, TSound, TWorldEdge } from "../../types.ts"
import { vars } from "../../variables.ts"
import type { TGear, THedgehog } from "../gear.ts"
import { doStepHedgehogMoving, HedgehogChAngle } from "../hedgehog.ts"
import { DeleteGear } from "../list.ts"
import { CheckCollision, CheckGearDrowning, WorldWrap } from "../utils.ts"

// uGearsRender.pas:46 RopePoints (`rounded` is render-only: the view rounds `ar`)
interface TRopePoint {
  X: hwFloat
  Y: hwFloat
  dLen: hwFloat
  b: boolean
  sx: boolean
  sy: boolean
  sb: boolean
}
export const RopePoints = { Count: 0, HookAngle: 0, ar: [] as TRopePoint[] }

const hhOf = (g: TGear): THedgehog => g.Hedgehog as THedgehog
const gf = (flag: number): boolean => (landState.GameFlags & flag) !== 0
const flipSign = (v: hwFloat): hwFloat => hw(!v.isNegative, v.Round, v.Frac)
// QWordValue shl 2 / shr 2 (sign bit untouched)
const shl2 = (v: hwFloat): hwFloat =>
  hw(v.isNegative, ((v.Round << 2) | (v.Frac >>> 30)) >>> 0, (v.Frac << 2) >>> 0)
const shr2 = (v: hwFloat): hwFloat =>
  hw(v.isNegative, v.Round >>> 2, ((v.Frac >>> 2) | (v.Round << 30)) >>> 0)

// Land[y, x] with the mask check, 0 outside the map
function landAt(x: number, y: number): number {
  const s = landState
  if ((y & s.LAND_HEIGHT_MASK) !== 0 || (x & s.LAND_WIDTH_MASK) !== 0) return 0
  return s.Land[y * s.LAND_WIDTH + x] as number
}

// shared prologue: hog gone → drop the rope (OutError non-fatal), else the camera follows the hog
function ropeHog(Gear: TGear): TGear | null {
  const HHGear = hhOf(Gear).Gear
  if (HHGear === null) {
    DeleteGear(Gear)
    return null
  }
  if (!vars.CurrentTeam?.ExtDriven && vars.FollowGear !== null) vars.FollowGear = HHGear
  return HHGear
}

// rope gone: rope stays selected if the current weapon is an alt-use one picked on the rope
function reselectRope(hh: THedgehog, canReselect: boolean): void {
  if (
    canReselect &&
    GetAmmoEntry(hh, TAmmoType.amRope).Count >= 1 &&
    ((vars.Ammoz[hh.CurAmmoType]?.Ammo.Propz ?? 0) & ammoprop_AltUse) !== 0 &&
    hh.MultiShootAttacks === 0
  )
    hh.CurAmmoType = TAmmoType.amRope
  vars.isCursorVisible = false
  ApplyAmmoChanges(hh)
}

// uGearsHandlersRope.pas:34 hog falls after release, attack shoots the rope again
function doStepRopeAfterAttack(Gear: TGear): void {
  const HHGear = ropeHog(Gear)
  if (HHGear === null) return
  const hh = hhOf(HHGear)
  const s = landState
  const tX = HHGear.X
  if (
    WorldWrap(HHGear) &&
    s.WorldEdge === TWorldEdge.weWrap &&
    (TestCollisionXwithGear(HHGear, 1) !== 0 || TestCollisionXwithGear(HHGear, -1) !== 0)
  ) {
    HHGear.X = tX
    HHGear.dX = hw(hwRound(tX) > s.leftX + HHGear.Radius * 2, HHGear.dX.Round, HHGear.dX.Frac)
  }
  if (hh.CurAmmoType === TAmmoType.amParachute && hwGt(HHGear.dY, _0_39)) {
    DeleteGear(Gear)
    ApplyAmmoChanges(hh)
    HHGear.Message |= gmLJump
    return
  }
  if (
    (HHGear.State & gstHHDriven) === 0 ||
    CheckGearDrowning(HHGear) ||
    TestCollisionYwithGear(HHGear, 1) !== 0
  ) {
    DeleteGear(Gear)
    reselectRope(hh, TestCollisionYwithGear(HHGear, 1) !== 0)
    return
  }
  HedgehogChAngle(HHGear)
  afterAttackFall(HHGear)
  if ((Gear.Message & gmAttack) !== 0) reshootRope(Gear, HHGear)
}

// uGearsHandlersRope.pas:78 free fall between two rope shots
function afterAttackFall(HHGear: TGear): void {
  if (TestCollisionXwithGear(HHGear, hwSign(HHGear.dX)) !== 0)
    HHGear.dX = SignAs(cLittle, HHGear.dX)
  if (HHGear.dY.isNegative && TestCollisionYwithGear(HHGear, -1) !== 0) HHGear.dY = _0
  HHGear.X = hwAdd(HHGear.X, HHGear.dX)
  HHGear.Y = hwAdd(HHGear.Y, HHGear.dY)
  HHGear.dY = hwAdd(HHGear.dY, vars.cGravity)
  if (gf(gfMoreWind)) HHGear.dX = hwAdd(HHGear.dX, hwDiv(vars.cWindSpeed, HHGear.Density))
}

// uGearsHandlersRope.pas:91
function reshootRope(Gear: TGear, HHGear: TGear): void {
  Gear.X = HHGear.X
  Gear.Y = HHGear.Y
  ApplyAngleBounds(hhOf(Gear), TAmmoType.amRope)
  Gear.dX = SignAs(AngleSin(HHGear.Angle), HHGear.dX)
  Gear.dY = hwNeg(AngleCos(HHGear.Angle))
  Gear.Friction = hwMulI(_4_5, vars.cRopePercent)
  Gear.Elasticity = _0
  Gear.State &= ~gsttmpFlag
  Gear.doStep = doStepRope
}

// uGearsHandlersRope.pas:106
function RopeDeleteMe(Gear: TGear, HHGear: TGear): void {
  HHGear.Message &= ~gmAttack
  HHGear.State = (HHGear.State | gstMoving) & ~gstWinner
  DeleteGear(Gear)
}

// uGearsHandlersRope.pas:116
function RopeWaitCollision(Gear: TGear, HHGear: TGear): void {
  HHGear.Message &= ~gmAttack
  HHGear.State |= gstMoving
  RopePoints.Count = 0
  Gear.Elasticity = _0
  Gear.doStep = doStepRopeAfterAttack
}

// uGearsHandlersRope.pas:128 release checks before the 4-tick swing step, null = rope gone
function ropeWorkPrologue(Gear: TGear): TGear | null {
  const HHGear = ropeHog(Gear)
  if (HHGear === null) return null
  if ((HHGear.State & gstHHDriven) === 0 || CheckGearDrowning(HHGear) || Gear.PortalCounter !== 0) {
    PlaySound(TSound.sndRopeRelease)
    RopeDeleteMe(Gear, HHGear)
    return null
  }
  if (vars.GameTicks % 4 !== 0) return null
  const s = landState
  const tX = HHGear.X
  if (
    WorldWrap(HHGear) &&
    s.WorldEdge === TWorldEdge.weWrap &&
    (TestCollisionXwithGear(HHGear, 1) !== 0 || TestCollisionXwithGear(HHGear, -1) !== 0)
  ) {
    PlaySound(TSound.sndRopeRelease)
    RopeDeleteMe(Gear, HHGear)
    HHGear.X = tX
    HHGear.dX = hw(hwRound(tX) > s.leftX + HHGear.Radius * 2, HHGear.dX.Round, HHGear.dX.Frac)
    return null
  }
  return HHGear
}

// uGearsHandlersRope.pas:166 steering, gravity and wind (hog speed scaled by 4)
function ropeForces(Gear: TGear, HHGear: TGear, ropeDx: hwFloat, ropeDy: hwFloat): void {
  HHGear.dX = shl2(HHGear.dX)
  HHGear.dY = shl2(HHGear.dY)
  if ((Gear.Message & gmLeft) !== 0 && TestCollisionXwithGear(HHGear, -1) === 0)
    HHGear.dX = hwSub(HHGear.dX, _0_0032)
  if ((Gear.Message & gmRight) !== 0 && TestCollisionXwithGear(HHGear, 1) === 0)
    HHGear.dX = hwAdd(HHGear.dX, _0_0032)
  if (TestCollisionYwithXYShift(HHGear, 0, 1, 1) !== 0) return
  // depending on the rope vector we know which X-side to check for collision
  const cd = ropeDx.isNegative === ropeDy.isNegative ? -1 : 1
  if (TestCollisionXwithXYShift(HHGear, hwMulI(_2, cd), 0, cd, true) === 0)
    HHGear.dY = hwAdd(HHGear.dY, hwMulI(vars.cGravity, 16))
  if (gf(gfMoreWind) && TestCollisionXwithGear(HHGear, hwSign(vars.cWindSpeed)) === 0)
    HHGear.dX = hwAdd(HHGear.dX, hwDiv(hwMulI(vars.cWindSpeed, 16), HHGear.Density))
}

// uGearsHandlersRope.pas:210 is the way blocked towards dir (±1 along the rope)?
function ropeBlocked(HHGear: TGear, ropeDx: hwFloat, ropeDy: hwFloat, dir: number): boolean {
  const sx = dir * hwSign(ropeDx)
  const sy = dir * hwSign(ropeDy)
  return (
    TestCollisionXwithXYShift(HHGear, hwMulI(_2, sx), 0, sx, true) !== 0 ||
    (!isZero(ropeDy) && TestCollisionYwithXYShift(HHGear, 0, sy, sy) !== 0)
  )
}

// uGearsHandlersRope.pas:210 Down/Up lengthen/shorten the rope
function ropeLength(Gear: TGear, HHGear: TGear, ropeDx: hwFloat, ropeDy: hwFloat): void {
  if (
    (Gear.Message & gmDown) !== 0 &&
    hwLt(Gear.Elasticity, Gear.Friction) &&
    !ropeBlocked(HHGear, ropeDx, ropeDy, 1)
  )
    Gear.Elasticity = hwAdd(Gear.Elasticity, _1_2)
  if (
    (Gear.Message & gmUp) !== 0 &&
    hwGt(Gear.Elasticity, _30) &&
    !ropeBlocked(HHGear, ropeDx, ropeDy, -1)
  )
    Gear.Elasticity = hwSub(Gear.Elasticity, _1_2)
}

// uGearsHandlersRope.pas:226 walk the rope from the hog end, add a point at the first land pixel
function ropeDivide(Gear: TGear, HHGear: TGear, ropeDx: hwFloat, ropeDy: hwFloat): boolean {
  const mdX = Gear.dX
  const mdY = Gear.dY
  let len = hwSub(Gear.Elasticity, _5)
  let nx = hwAdd(Gear.X, hwMul(mdX, len))
  let ny = hwAdd(Gear.Y, hwMul(mdY, len))
  const tx = hwMul(mdX, _1_2) // should be the same as increase step
  const ty = hwMul(mdY, _1_2)
  while (hwGt(len, _3)) {
    if (landAt(hwRound(nx), hwRound(ny)) > lfAllObjMask) {
      addRopePoint(Gear, HHGear, { ropeDx, ropeDy, len })
      return true
    }
    nx = hwSub(nx, tx)
    ny = hwSub(ny, ty)
    len = hwSub(len, _1_2)
  }
  return false
}

// uGearsHandlersRope.pas:238 the old anchor becomes a rope point, the anchor moves to the land pixel
function addRopePoint(
  Gear: TGear,
  HHGear: TGear,
  r: { ropeDx: hwFloat; ropeDy: hwFloat; len: hwFloat },
): void {
  const t = hwDiv(_1, Distance(r.ropeDx, r.ropeDy))
  // old rope pos
  const nx = hwMul(r.ropeDx, t)
  const ny = hwMul(r.ropeDy, t)
  if (RopePoints.Count === 0)
    RopePoints.HookAngle =
      (Math.atan2(hwFloat2Float(Gear.dY), hwFloat2Float(Gear.dX)) * 180) / Math.PI
  RopePoints.ar[RopePoints.Count] = {
    X: Gear.X,
    Y: Gear.Y,
    b: hwGt(hwMul(nx, HHGear.dY), hwMul(ny, HHGear.dX)),
    sx: Gear.dX.isNegative,
    sy: Gear.dY.isNegative,
    sb: hwLt(hwAbs(Gear.dX), hwAbs(Gear.dY)),
    dLen: r.len,
  }
  Gear.X = hwAdd(Gear.X, hwMul(nx, r.len))
  Gear.Y = hwAdd(Gear.Y, hwMul(ny, r.len))
  RopePoints.Count++
  if (RopePoints.Count > MAXROPEPOINTS) throw new Error("Rope points overflow")
  Gear.Elasticity = hwSub(Gear.Elasticity, r.len)
  Gear.Friction = hwSub(Gear.Friction, r.len)
}

// uGearsHandlersRope.pas:276 remove the last rope point once the rope swung back past it
function ropeUndivide(Gear: TGear, HHGear: TGear): void {
  const last = RopePoints.ar[RopePoints.Count - 1] as TRopePoint
  const tx = last.X
  const ty = last.Y
  let mdX = hwSub(tx, Gear.X)
  let mdY = hwSub(ty, Gear.Y)
  const ropeDx = hwSub(tx, HHGear.X)
  const ropeDy = hwSub(ty, HHGear.Y)
  if (last.b === hwGt(hwMul(mdX, ropeDy), hwMul(ropeDx, mdY))) return
  RopePoints.Count--
  Gear.X = tx
  Gear.Y = ty
  if (undivideWrongSide(last, ropeDx, ropeDy)) {
    Gear.Elasticity = hwSub(Gear.Elasticity, last.dLen)
    Gear.Friction = hwSub(Gear.Friction, last.dLen)
    return
  }
  Gear.Elasticity = hwAdd(Gear.Elasticity, last.dLen)
  Gear.Friction = hwAdd(Gear.Friction, last.dLen)
  // restore hog position
  const len = hwDiv(_1, Distance(mdX, mdY))
  mdX = hwMul(mdX, len)
  mdY = hwMul(mdY, len)
  HHGear.X = hwSub(Gear.X, hwMul(mdX, Gear.Elasticity))
  HHGear.Y = hwSub(Gear.Y, hwMul(mdY, Gear.Elasticity))
}

// uGearsHandlersRope.pas:292 opposite quadrant: don't restore the hog position, just drop the point
function undivideWrongSide(p: TRopePoint, ropeDx: hwFloat, ropeDy: hwFloat): boolean {
  const sameX = ropeDx.isNegative === p.sx
  const sameY = ropeDy.isNegative === p.sy
  if (sameX && sameY) return true
  // previous check could be inaccurate in vertical/horizontal rope positions
  if (sameX !== sameY) return p.sb ? sameY : sameX
  return false
}

// uGearsHandlersRope.pas:318 bounce off land, Left/Right + Up/Down kick, speed cap
function ropeBounce(Gear: TGear, HHGear: TGear): void {
  let haveCollision = false
  const sx = hwSign(HHGear.dX)
  if (TestCollisionXwithXYShift(HHGear, hwMulI(_2, sx), 0, sx, true) !== 0) {
    HHGear.dX = hwMul(hwNeg(_0_6), HHGear.dX)
    haveCollision = true
  }
  const sy = hwSign(HHGear.dY)
  if (TestCollisionYwithXYShift(HHGear, 0, sy, sy) !== 0) {
    HHGear.dY = hwMul(hwNeg(_0_6), HHGear.dY)
    haveCollision = true
  }
  if (
    haveCollision &&
    (Gear.Message & (gmLeft | gmRight)) !== 0 &&
    (Gear.Message & (gmUp | gmDown)) !== 0
  ) {
    HHGear.dX = SignAs(hwAdd(hwAbs(HHGear.dX), _0_8), HHGear.dX)
    HHGear.dY = SignAs(hwAdd(hwAbs(HHGear.dY), _0_8), HHGear.dY)
  }
  let len = hwAdd(hwSqr(HHGear.dX), hwSqr(HHGear.dY))
  if (hwGt(len, _10)) {
    len = hwDiv(_3_2, hwSqrt(len))
    HHGear.dX = hwMul(HHGear.dX, len)
    HHGear.dY = hwMul(HHGear.dY, len)
  }
}

// uGearsHandlersRope.pas:343 does the anchor (or the first rope point) still touch land?
function ropeHasContact(Gear: TGear): boolean {
  if (landAt(hwRound(Gear.X), hwRound(Gear.Y)) !== 0) return true
  const tx = Gear.X
  const ty = Gear.Y
  if (RopePoints.Count > 0) {
    // set gear location to the remote end of the rope, the attachment point
    const p0 = RopePoints.ar[0] as TRopePoint
    Gear.X = p0.X
    Gear.Y = p0.Y
  }
  CheckCollision(Gear)
  // if we haven't found any collision yet then check the other side too
  if ((Gear.State & gstCollision) === 0) {
    Gear.dX = flipSign(Gear.dX)
    Gear.dY = flipSign(Gear.dY)
    CheckCollision(Gear)
    Gear.dX = flipSign(Gear.dX)
    Gear.dY = flipSign(Gear.dY)
  }
  Gear.X = tx
  Gear.Y = ty
  return (Gear.State & gstCollision) !== 0
}

// uGearsHandlersRope.pas:128 swinging on the rope (every 4th tick)
function doStepRopeWork(Gear: TGear): void {
  const HHGear = ropeWorkPrologue(Gear)
  if (HHGear === null) return
  // vector between hedgehog and rope attaching point (before the forces move the hog)
  const ropeDx = hwSub(HHGear.X, Gear.X)
  const ropeDy = hwSub(HHGear.Y, Gear.Y)
  ropeForces(Gear, HHGear, ropeDx, ropeDy)
  let mdX = hwAdd(ropeDx, HHGear.dX)
  let mdY = hwAdd(ropeDy, HHGear.dY)
  const len = hwDiv(_1, Distance(mdX, mdY))
  // rope vector plus hedgehog direction vector normalized
  mdX = hwMul(mdX, len)
  mdY = hwMul(mdY, len)
  // for visual purposes only
  Gear.dX = mdX
  Gear.dY = mdY
  const tx = HHGear.X
  const ty = HHGear.Y
  ropeLength(Gear, HHGear, ropeDx, ropeDy)
  HHGear.X = hwAdd(Gear.X, hwMul(mdX, Gear.Elasticity))
  HHGear.Y = hwAdd(Gear.Y, hwMul(mdY, Gear.Elasticity))
  HHGear.dX = hwSub(HHGear.X, tx)
  HHGear.dY = hwSub(HHGear.Y, ty)
  if (!ropeDivide(Gear, HHGear, ropeDx, ropeDy) && RopePoints.Count > 0) ropeUndivide(Gear, HHGear)
  ropeBounce(Gear, HHGear)
  // if the attack key is pressed, lose rope contact as well
  const haveCollision = ropeHasContact(Gear) && (Gear.Message & gmAttack) === 0
  HHGear.dX = shr2(HHGear.dX)
  HHGear.dY = shr2(HHGear.dY)
  if (!haveCollision && (Gear.State & gsttmpFlag) !== 0) {
    PlaySound(TSound.sndRopeRelease)
    if (hhOf(Gear).CurAmmoType === TAmmoType.amParachute) RopeDeleteMe(Gear, HHGear)
    else RopeWaitCollision(Gear, HHGear)
  } else {
    Gear.State |= gsttmpFlag
  }
}

// uGearsHandlersRope.pas:396
function RopeRemoveFromAmmo(Gear: TGear, HHGear: TGear): void {
  if ((Gear.State & gstAttacked) !== 0) return
  const hh = hhOf(HHGear)
  OnUsedAmmo(hh)
  Gear.State |= gstAttacked
  ApplyAmmoChanges(hh)
}

// uGearsHandlersRope.pas:423 hook grabbed land: start swinging
function ropeAttached(Gear: TGear, HHGear: TGear): void {
  Gear.doStep = doStepRopeWork
  PlaySound(TSound.sndRopeAttach)
  HHGear.State &= ~(gstAttacking | gstHHJumping | gstHHHJump)
  HHGear.Message &= ~gmAttack
  RopeRemoveFromAmmo(Gear, HHGear)
}

// uGearsHandlersRope.pas:430 hog moving while the rope flies: hook grabs land along the rope
function attachWhileMoving(Gear: TGear, HHGear: TGear): boolean {
  doStepHedgehogMoving(HHGear)
  Gear.X = hwAdd(Gear.X, HHGear.dX)
  Gear.Y = hwAdd(Gear.Y, HHGear.dY)
  // hog can teleport up to 5 px upwards when sliding: recalculate the rope length
  Gear.Elasticity = int2hwFloat(
    hwRound(hwAdd(Distance(hwSub(Gear.X, HHGear.X), hwSub(Gear.Y, HHGear.Y)), _0_001)),
  )
  let tt = Gear.Elasticity
  let tx = _0
  let ty = _0
  while (hwGt(tt, _20)) {
    if (landAt(hwRound(hwAdd(Gear.X, tx)), hwRound(hwAdd(Gear.Y, ty))) > lfAllObjMask) {
      Gear.X = hwAdd(Gear.X, tx)
      Gear.Y = hwAdd(Gear.Y, ty)
      Gear.Elasticity = tt
      ropeAttached(Gear, HHGear)
      return true
    }
    tx = hwAdd(tx, hwAdd(Gear.dX, Gear.dX))
    ty = hwAdd(ty, hwAdd(Gear.dY, Gear.dY))
    tt = hwSub(tt, _2)
  }
  return false
}

// uGearsHandlersRope.pas:405 rope destroyed by a bouncy / wrapping world edge
function hitsWorldEdge(Gear: TGear): boolean {
  const s = landState
  if (WorldWrap(Gear) && s.WorldEdge === TWorldEdge.weWrap) return true
  // read X after WorldWrap: a weBounce bounce has already moved it back inside
  const x = hwRound(Gear.X)
  return s.WorldEdge === TWorldEdge.weBounce && (x <= s.leftX || x >= s.rightX)
}

// uGearsHandlersRope.pas:484 hook missed: too long, key released, hog hurt or turn over
const attachGivesUp = (Gear: TGear, HHGear: TGear): boolean =>
  hwGt(Gear.Elasticity, Gear.Friction) ||
  (Gear.Message & gmAttack) === 0 ||
  (HHGear.State & gstHHDriven) === 0 ||
  HHGear.Damage > 0

// uGearsHandlersRope.pas:406 hook flies outwards 1 px per tick
function doStepRopeAttach(Gear: TGear): void {
  Gear.X = hwSub(Gear.X, Gear.dX)
  Gear.Y = hwSub(Gear.Y, Gear.dY)
  Gear.Elasticity = hwAdd(Gear.Elasticity, _1)
  const HHGear = ropeHog(Gear)
  if (HHGear === null) return
  // shortcut: hook through the world wrap edge is not allowed in Pascal either (open item there)
  if (hitsWorldEdge(Gear)) {
    HHGear.State &= ~(gstAttacking | gstHHJumping | gstHHHJump)
    HHGear.Message &= ~gmAttack
    DeleteGear(Gear)
    reselectRope(hhOf(HHGear), true)
    return
  }
  DeleteCI(HHGear)
  if ((HHGear.State & gstMoving) !== 0 && attachWhileMoving(Gear, HHGear)) return
  Gear.CollisionMask = hwLt(Gear.Elasticity, _20) ? lfLandMask : lfNotCurHogCrate
  CheckCollision(Gear)
  if ((Gear.State & gstCollision) !== 0) {
    // Pascal dangling else: a hit closer than 10 px (own hog) makes the next check give up
    if (!hwLt(Gear.Elasticity, _10)) {
      ropeAttached(Gear, HHGear)
      return
    }
    Gear.Elasticity = _10000
  }
  if (attachGivesUp(Gear, HHGear)) {
    HHGear.State &= ~gstAttacking
    HHGear.Message &= ~gmAttack
    DeleteGear(Gear)
    reselectRope(hhOf(HHGear), true)
    return
  }
  if (CheckGearDrowning(HHGear)) DeleteGear(Gear)
}

// uGearsHandlersRope.pas:540 rope shot: the hook flies from the hog along the aim
export function doStepRope(Gear: TGear): void {
  Gear.dX = hwNeg(Gear.dX)
  Gear.dY = hwNeg(Gear.dY)
  Gear.doStep = doStepRopeAttach
  PlaySound(TSound.sndRopeShot)
}

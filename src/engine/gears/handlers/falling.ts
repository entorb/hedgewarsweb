// Port of the generic movement handlers of uGearsHandlersMess.pas:
// doStepDrowningGear, doStepFallingGear (core bounce physics), doStepGrave.
import {
  CheckCoordInWater,
  TestCollisionXwithGear,
  TestCollisionY,
  TestCollisionYwithGear,
} from "../../collisions.ts"
import {
  gfMoreWind,
  gmDestroy,
  gstCollision,
  gstMoving,
  gstNoGravity,
  gstSubmersible,
  lfBouncy,
  lfIce,
} from "../../consts.ts"
import { PlaySound } from "../../events.ts"
import {
  hw,
  hwAbs,
  hwAdd,
  hwDiv,
  type hwFloat,
  hwGt,
  hwLt,
  hwMul,
  hwNeg,
  hwRound,
  hwSign,
  hwSub,
} from "../../fixed.ts"
import { _0, _0_1, _0_2, _0_9, _0_02, _0_03, _0_15, _0_999, _1div1024 } from "../../fixedConsts.ts"
import { landState } from "../../land/land.ts"
import { GetRandom } from "../../random.ts"
import { TGearType, type TSound, TWorldEdge } from "../../types.ts"
import { vars } from "../../variables.ts"
import type { TGear } from "../gear.ts"
import { DeleteGear } from "../list.ts"
import { AddBounceEffectForGear, CheckGearDrowning, WorldWrap } from "../utils.ts"

const cVisibleWater = 128 // uConsts.pas:172

// |a| + |b| as Pascal "a.QWordValue + b.QWordValue"
const qsum = (a: hwFloat, b: hwFloat): hwFloat => hwAdd(hwAbs(a), hwAbs(b))
const withSign = (f: hwFloat, neg: boolean): hwFloat => hw(neg, f.Round, f.Frac)

// uGearsHandlersMess.pas:289 (bubbles are visual; water opacity is always < $FF here)
// uGearsHandlersMess.pas:356 big gears sink a sprite size (SpritesData constants, getDimensions false) below sight
const drownTolerance: Partial<Record<TGearType, number>> = {
  [TGearType.gtPiano]: 128, // sprPiano height
  [TGearType.gtRCPlane]: 64, // sprPlane width
  [TGearType.gtKnife]: 64, // sprKnife height
  [TGearType.gtDynamite]: 32, // sprDynamite height
  [TGearType.gtSnowball]: 16, // sprSnowball height
}

export function doStepDrowningGear(Gear: TGear): void {
  const s = landState
  if (Gear.Timer === 0) {
    DeleteGear(Gear)
    return
  }
  vars.AllInactive = false
  Gear.Timer--
  Gear.Y = hwAdd(Gear.Y, vars.cDrownSpeed)
  if (s.cWaterLine > hwRound(Gear.Y) + Gear.Radius) {
    if (s.leftX + Gear.Radius > hwRound(Gear.X)) Gear.X = hwSub(Gear.X, vars.cDrownSpeed)
    else Gear.X = hwAdd(Gear.X, vars.cDrownSpeed)
  } else Gear.X = hwAdd(Gear.X, hwMul(Gear.dX, vars.cDrownSpeed))
  const d = drownTolerance[Gear.Kind] ?? Gear.Radius * 2
  if (hwRound(Gear.Y) > d + s.cWaterLine + cVisibleWater) DeleteGear(Gear)
}

// bounce off land hit vertically (both dY branches of doStepFallingGear)
function bounceV(Gear: TGear, land: number): void {
  if ((land & lfIce) === 0) {
    Gear.dX = hwMul(Gear.dX, Gear.Friction)
  } else {
    Gear.dX = hwMul(Gear.dX, hwAdd(_0_9, hwMul(Gear.Friction, _0_1)))
  }
  if (Gear.AdvBounce === 0 || (land & lfBouncy) === 0) {
    Gear.dY = hwMul(hwNeg(Gear.dY), Gear.Elasticity)
    Gear.State |= gstCollision
  } else Gear.dY = hwMul(hwNeg(Gear.dY), vars.cElastic)
}

// returns [land, collV, isFalling]
function testVertical(Gear: TGear): [number, number, boolean] {
  if (Gear.dY.isNegative) {
    let land = TestCollisionYwithGear(Gear, -1)
    if (land !== 0) {
      bounceV(Gear, land)
      return [land, -1, false]
    }
    if (Gear.AdvBounce === 1) {
      land = TestCollisionYwithGear(Gear, 1)
      return [land, land === 0 ? 0 : 1, true]
    }
    return [land, 0, true]
  }
  let land = TestCollisionYwithGear(Gear, 1)
  if (land !== 0) {
    bounceV(Gear, land)
    return [land, 1, false]
  }
  if (Gear.AdvBounce === 1) {
    land = TestCollisionYwithGear(Gear, -1)
    return [land, land === 0 ? 0 : -1, true]
  }
  return [land, 0, true]
}

// returns [xland, collH]
function testHorizontal(Gear: TGear): [number, number] {
  let xland = TestCollisionXwithGear(Gear, hwSign(Gear.dX))
  if (xland !== 0) {
    const collH = hwSign(Gear.dX)
    const plain = Gear.AdvBounce === 0 || (xland & lfBouncy) === 0
    const e = plain ? Gear.Elasticity : vars.cElastic
    Gear.dX = hwMul(hwNeg(Gear.dX), e)
    Gear.dY = hwMul(Gear.dY, e)
    if (plain) Gear.State |= gstCollision
    return [xland, collH]
  }
  if (Gear.AdvBounce === 1) {
    xland = TestCollisionXwithGear(Gear, -hwSign(Gear.dX))
    return [xland, xland === 0 ? 0 : -hwSign(Gear.dX)]
  }
  return [xland, 0]
}

// uGearsHandlersMess.pas:495 45° corner bounce (AdvBounce)
function cornerBounce(
  Gear: TGear,
  collV: number,
  collH: number,
  tdX: hwFloat,
  tdY: hwFloat,
  lands: number,
): void {
  if ((lands & lfBouncy) === 0) {
    Gear.dX = hwMul(hwMul(tdY, Gear.Elasticity), Gear.Friction)
    Gear.dY = hwMul(tdX, Gear.Elasticity)
    Gear.State |= gstCollision
  } else {
    Gear.dX = hwMul(hwMul(tdY, vars.cElastic), Gear.Friction)
    Gear.dY = hwMul(tdX, vars.cElastic)
  }
  let nx = tdX.isNegative
  let ny = tdY.isNegative
  if (collV > 0 && collH > 0 && !tdX.isNegative && !tdY.isNegative) {
    nx = true
    ny = true
  } else if (collV > 0 && collH < 0 && (tdX.isNegative || tdY.isNegative)) {
    ny = !tdY.isNegative
    if (!tdY.isNegative) nx = false
  } else if (collV < 0 && collH > 0 && !tdX.isNegative) {
    nx = true
    ny = false
  } else if (collV < 0 && collH < 0 && tdX.isNegative && tdY.isNegative) nx = false
  Gear.dX = withSign(Gear.dX, nx)
  Gear.dY = withSign(Gear.dY, ny)
  Gear.AdvBounce = 10
}

function impactSound(Gear: TGear, lands: number): void {
  if ((lands & lfBouncy) !== 0 && (hwGt(hwAbs(Gear.dX), _0_15) || hwGt(hwAbs(Gear.dY), _0_15))) {
    AddBounceEffectForGear(Gear)
    return
  }
  if (
    Gear.nImpactSounds > 0 &&
    (Gear.State & gstCollision) !== 0 &&
    ((Gear.Kind !== TGearType.gtMine && Gear.Damage !== 0) || (Gear.State & gstMoving) !== 0) &&
    ((Gear.Radius < 3 && hwLt(Gear.dY, hwNeg(_0_1))) ||
      (Gear.Radius >= 3 && (hwGt(hwAbs(Gear.dX), _0_1) || hwGt(hwAbs(Gear.dY), _0_1))))
  ) {
    PlaySound((Gear.ImpactSound + GetRandom(Gear.nImpactSounds)) as TSound)
  }
}

// uGearsHandlersMess.pas:372 world wrap collision part
function fallingWorldWrap(Gear: TGear, tX: hwFloat, gX: number): void {
  const s = landState
  if (
    Gear.Kind !== TGearType.gtGenericFaller &&
    WorldWrap(Gear) &&
    s.WorldEdge === TWorldEdge.weWrap &&
    (TestCollisionXwithGear(Gear, 1) !== 0 || TestCollisionXwithGear(Gear, -1) !== 0)
  ) {
    if (!Gear.Sticky) {
      Gear.X = tX
      Gear.dX = withSign(Gear.dX, gX > s.leftX + Gear.Radius * 2)
      Gear.dX = hwMul(Gear.dX, Gear.Friction)
    }
    Gear.State |= gstCollision
  }
}

// uGearsHandlersMess.pas:372 gravity (and wind) while falling
function fallingGravity(Gear: TGear, land: number): void {
  Gear.dY = hwAdd(Gear.dY, vars.cGravity)
  if (
    (landState.GameFlags & gfMoreWind) !== 0 &&
    vars.TurnTimeLeft > 0 &&
    land === 0 &&
    hwGt(qsum(Gear.dX, Gear.dY), _0_02)
  ) {
    Gear.dX = hwAdd(Gear.dX, hwDiv(vars.cWindSpeed, Gear.Density))
  }
}

// uGearsHandlersMess.pas:372 speed clamp and water drag
function fallingClampSpeed(Gear: TGear, gX: number, gY: number): void {
  if (Gear.dX.Round > 1) Gear.dX = hw(Gear.dX.isNegative, 2, 0)
  if (Gear.dY.Round > 1) Gear.dY = hw(Gear.dY.isNegative, 2, 0)
  if ((Gear.State & gstSubmersible) !== 0 && CheckCoordInWater(gX, gY)) {
    Gear.dX = hwMul(Gear.dX, _0_999)
    Gear.dY = hwMul(Gear.dY, _0_999)
  }
}

// uGearsHandlersMess.pas:372
export function doStepFallingGear(Gear: TGear): void {
  const s = landState
  const tX = Gear.X
  const gX = hwRound(Gear.X)
  const gY = hwRound(Gear.Y)
  Gear.State &= ~gstCollision
  fallingWorldWrap(Gear, tX, gX)
  fallingClampSpeed(Gear, gX, gY)
  const tdX = Gear.dX
  const tdY = Gear.dY
  if (
    gX < Math.min(Math.trunc(s.LAND_WIDTH / -2), -2048) ||
    gX > Math.max(Math.trunc((s.LAND_WIDTH * 3) / 2), 6144)
  ) {
    Gear.Message |= gmDestroy
  }
  let [land, collV, isFalling] = testVertical(Gear)
  const [xland, collH] = testHorizontal(Gear)
  if (
    collV !== 0 &&
    collH !== 0 &&
    Gear.AdvBounce === 1 &&
    (collV === -1 || hwGt(qsum(tdX, tdY), _0_2))
  ) {
    cornerBounce(Gear, collV, collH, tdX, tdY, xland | land)
    isFalling = false
  }
  if (Gear.AdvBounce > 1) Gear.AdvBounce--
  if (isFalling && (Gear.State & gstNoGravity) === 0) fallingGravity(Gear, xland | land)
  Gear.X = hwAdd(Gear.X, Gear.dX)
  Gear.Y = hwAdd(Gear.Y, Gear.dY)
  CheckGearDrowning(Gear)
  if (!isFalling && hwLt(qsum(Gear.dX, Gear.dY), _0_02)) {
    Gear.State &= ~gstMoving
  } else {
    Gear.State |= gstMoving
  }
  land = xland | land
  if ((land & lfBouncy) !== 0 && hwLt(hwAbs(Gear.dX), _0_15) && hwLt(hwAbs(Gear.dY), _0_15)) {
    Gear.State |= gstCollision
  }
  impactSound(Gear, land)
}

// uGearsHandlersMess.pas:1001
export function doStepGrave(Gear: TGear): void {
  if ((Gear.Message & gmDestroy) !== 0) {
    DeleteGear(Gear)
    return
  }
  vars.AllInactive = false
  if (Gear.dY.isNegative && TestCollisionY(Gear, -1) !== 0) Gear.dY = _0
  if (!Gear.dY.isNegative && TestCollisionY(Gear, 1) !== 0) {
    Gear.dY = hwMul(hwNeg(Gear.dY), Gear.Elasticity)
    if (hwGt(Gear.dY, hwNeg(_1div1024))) {
      Gear.Active = false
      return
    }
    if (hwLt(Gear.dY, hwNeg(_0_03))) PlaySound(Gear.ImpactSound)
  }
  Gear.Y = hwAdd(Gear.Y, Gear.dY)
  CheckGearDrowning(Gear)
  Gear.dY = hwAdd(Gear.dY, vars.cGravity)
}

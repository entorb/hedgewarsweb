// Port of uGearsHandlersMess.pas: jetpack (thrusts the hog with up/left/right, burns fuel = Health).
import { ApplyAmmoChanges, GetAmmoEntry } from "../../ammos.ts"
import { CheckCoordInWater, TestCollisionYwithGear } from "../../collisions.ts"
import {
  ammoprop_AltUse,
  gmAttack,
  gmLeft,
  gmPrecise,
  gmRight,
  gmUp,
  gstAttacking,
  gstMoving,
  gsttmpFlag,
  JETPACK_FUEL_INFINITE,
} from "../../consts.ts"
import { PlaySound, visualRandom } from "../../events.ts"
import { hwAdd, hwGt, hwLt, hwMul, hwNeg, hwRound, hwSub, SignAs } from "../../fixed.ts"
import { _0, _0_1, _0_2, _0_7, _256 } from "../../fixedConsts.ts"
import { landState } from "../../land/land.ts"
import { TAmmoType, TSound, TVisualGearType } from "../../types.ts"
import { vars } from "../../variables.ts"
import { AddVisualGear } from "../../visual/visualGears.ts"
import type { TGear } from "../gear.ts"
import { AfterAttack, doStepHedgehogMoving, HedgehogChAngle } from "../hedgehog.ts"
import { DeleteGear } from "../list.ts"

const cVisibleWater = 128 // uConsts.pas:172
const fuel = 50

function bubblesUp(HHGear: TGear): void {
  for (let i = visualRandom(10) + 10; i >= 0; i--) {
    const x = hwRound(HHGear.X) - 8 + visualRandom(16)
    const b = AddVisualGear(x, hwRound(HHGear.Y) + 16 + visualRandom(8), TVisualGearType.vgtBubble)
    if (b !== null) b.dY = visualRandom(20) / 10 + 0.1
  }
}

function bubblesSide(HHGear: TGear, left: boolean): void {
  for (let i = visualRandom(5) + 5; i >= 0; i--) {
    const x = hwRound(HHGear.X) + visualRandom(8)
    const b = AddVisualGear(x, hwRound(HHGear.Y) - 8 + visualRandom(16), TVisualGearType.vgtBubble)
    if (b === null) continue
    b.dX = (visualRandom(10) / 10 + 0.02) * -1
    b.X += left ? 28 : -28
    if (left) b.dX = -b.dX
  }
}

// uGearsHandlersMess.pas:4536 up thrust
function thrustUp(Gear: TGear, HHGear: TGear, isUnderwater: boolean): void {
  if (!HHGear.dY.isNegative || hwGt(HHGear.Y, hwNeg(_256))) {
    if (isUnderwater) {
      HHGear.dY = hwSub(HHGear.dY, hwMul(_0_2, _0_7))
      bubblesUp(HHGear)
    } else {
      PlaySound(TSound.sndJetpackBoost)
      HHGear.dY = hwSub(HHGear.dY, _0_2)
    }
  }
  if (Gear.Health !== JETPACK_FUEL_INFINITE) Gear.Health -= fuel
  Gear.MsgParam |= gmUp
  Gear.Timer = vars.GameTicks
}

// uGearsHandlersMess.pas:4536 sideways thrust
function thrustSide(Gear: TGear, HHGear: TGear, isUnderwater: boolean): void {
  const left = (HHGear.Message & gmLeft) !== 0
  const move = SignAs(_0_2, { ..._0, isNegative: left })
  HHGear.dX = hwAdd(HHGear.dX, hwMul(move, _0_1))
  if (isUnderwater) {
    bubblesSide(HHGear, left)
  } else {
    PlaySound(TSound.sndJetpackBoost)
  }
  if (Gear.Health !== JETPACK_FUEL_INFINITE) Gear.Health -= Math.trunc(fuel / 5)
  Gear.MsgParam |= HHGear.Message & (gmLeft | gmRight)
  Gear.Timer = vars.GameTicks
}

// uGearsHandlersMess.pas:4536 jetpack is over: give the hog back
function jetpackEnd(Gear: TGear, HHGear: TGear): void {
  HHGear.Message = 0
  HHGear.Active = true
  HHGear.State |= gstMoving
  const hh = HHGear.Hedgehog as NonNullable<TGear["Hedgehog"]>
  if (
    GetAmmoEntry(hh, TAmmoType.amJetpack).Count >= 1 &&
    ((vars.Ammoz[hh.CurAmmoType]?.Ammo.Propz ?? 0) & ammoprop_AltUse) !== 0 &&
    hh.MultiShootAttacks === 0
  ) {
    hh.CurAmmoType = TAmmoType.amJetpack
  }
  vars.isCursorVisible = false
  ApplyAmmoChanges(hh)
  DeleteGear(Gear)
}

// uGearsHandlersMess.pas:4536 the jetpack is over when hurt, in deep water, out of turn time, landed or attack
function jetpackDone(Gear: TGear, HHGear: TGear): boolean {
  return (
    HHGear.Damage !== 0 ||
    landState.cWaterLine + cVisibleWater * 4 < hwRound(HHGear.Y) ||
    vars.TurnTimeLeft === 0 ||
    ((vars.GameTicks & 0x1_ff) === 0 &&
      !HHGear.dY.isNegative &&
      TestCollisionYwithGear(HHGear, 1) !== 0) ||
    (Gear.Message & gmAttack) !== 0
  )
}

// uGearsHandlersMess.pas:4536 input -> thrust; precise only aims
function jetpackInput(Gear: TGear, HHGear: TGear, isUnderwater: boolean): void {
  if ((HHGear.Message & gmPrecise) !== 0) {
    HedgehogChAngle(HHGear)
  } else if (Gear.Health > 0 || Gear.Health === JETPACK_FUEL_INFINITE) {
    if ((HHGear.Message & gmUp) !== 0) thrustUp(Gear, HHGear, isUnderwater)
    if ((HHGear.Message & (gmLeft | gmRight)) !== 0) thrustSide(Gear, HHGear, isUnderwater)
  }
}

// uGearsHandlersMess.pas:4536 thrust flags timeout, fuel clamp and fuel text value
function jetpackFuel(Gear: TGear): void {
  // erases them all at once :-/
  if (Gear.Timer !== 0 && vars.GameTicks - Gear.Timer > 250) {
    Gear.Timer = 0
    Gear.MsgParam = 0
  }
  if (Gear.Health < 0 && Gear.Health !== JETPACK_FUEL_INFINITE) Gear.Health = 0
  const i = Math.trunc(Gear.Health / 20)
  if (i !== Gear.Damage && (vars.GameTicks & 0x3f) === 0) Gear.Damage = i
}

// uGearsHandlersMess.pas:4536 move the hog (a gear on the start ramp only slides along)
function jetpackMove(Gear: TGear, HHGear: TGear, isUnderwater: boolean): void {
  HHGear.State |= gstMoving
  Gear.X = HHGear.X
  Gear.Y = HHGear.Y
  const outside = hwLt(HHGear.X, _0) || hwRound(HHGear.X) > landState.LAND_WIDTH
  if (!isUnderwater && landState.hasBorder && outside) {
    HHGear.dY = { ...HHGear.dY, isNegative: false }
  }
  if ((Gear.State & gsttmpFlag) === 0 || hwLt(HHGear.dY, _0)) {
    doStepHedgehogMoving(HHGear)
  } else {
    HHGear.dX = SignAs(_0, HHGear.dX)
  }
}

// uGearsHandlersMess.pas:4536
// shortcut: fuel text is drawn by the view from Damage (= Health / 20), no texture here
function doStepJetpackWork(Gear: TGear): void {
  const isUnderwater = CheckCoordInWater(hwRound(Gear.X), hwRound(Gear.Y) + Gear.Radius)
  if (Gear.Pos > 0) Gear.Pos--
  vars.AllInactive = false
  const HHGear = Gear.Hedgehog?.Gear
  if (!HHGear) {
    DeleteGear(Gear)
    return
  }
  jetpackInput(Gear, HHGear, isUnderwater)
  jetpackFuel(Gear)
  const keys = gmAttack | gmUp | gmLeft | gmRight
  if (
    (HHGear.Message & keys) !== 0 &&
    (HHGear.Message & gmPrecise) === 0 &&
    (Gear.State & gsttmpFlag) !== 0
  ) {
    Gear.State &= ~gsttmpFlag
    HHGear.dX = Gear.dX
  }
  if ((HHGear.Message & gmPrecise) === 0) HHGear.Message &= ~(gmUp | gmLeft | gmRight)
  jetpackMove(Gear, HHGear, isUnderwater)
  if (jetpackDone(Gear, HHGear)) jetpackEnd(Gear, HHGear)
}

// uGearsHandlersMess.pas:4677
export function doStepJetpack(Gear: TGear): void {
  Gear.Pos = 0
  Gear.doStep = doStepJetpackWork
  const HHGear = Gear.Hedgehog?.Gear
  if (!HHGear) return
  PlaySound(TSound.sndJetpackLaunch)
  vars.FollowGear = HHGear
  AfterAttack()
  HHGear.State &= ~gstAttacking
  HHGear.Message &= ~(gmAttack | gmUp | gmPrecise | gmLeft | gmRight)
  if (hwLt(HHGear.dY, _0_1) && hwGt(HHGear.dY, hwNeg(_0_1))) {
    Gear.State |= gsttmpFlag
    HHGear.dY = hwSub(HHGear.dY, _0_2)
    Gear.dX = HHGear.dX
  }
}

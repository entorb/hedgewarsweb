// Port of uGearsHandlersMess.pas: birdy (carries the hog, lays eggs) and its eggs.
import { i18n } from "../../../data/i18n.ts"
import { TestCollisionYwithGear } from "../../collisions.ts"
import {
  BIRDY_ENERGY_INFINITE,
  EXPLPoisoned,
  gmAttack,
  gmLeft,
  gmPrecise,
  gmRight,
  gmUp,
  gstAnimation,
  gstAttacking,
  gstCollision,
  gstHHDriven,
  gstMoving,
  gsttmpFlag,
} from "../../consts.ts"
import { emit, PlaySound, visualRandom } from "../../events.ts"
import { hwAdd, hwGt, hwLt, hwMul, hwNeg, hwRound, hwSub, int2hwFloat } from "../../fixed.ts"
import { _0, _0_1, _0_2, _0_5, _256 } from "../../fixedConsts.ts"
import { TGearType, TSound, TVisualGearType } from "../../types.ts"
import { vars } from "../../variables.ts"
import { AddVisualGear } from "../../visual/visualGears.ts"
import type { TGear } from "../gear.ts"
import { AfterAttack, doStepHedgehogMoving } from "../hedgehog.ts"
import { AddGear, DeleteGear } from "../list.ts"
import { CalcRotationDirAngle, CheckGearDrowning, doMakeExplosion } from "../utils.ts"
import { doStepFallingGear } from "./falling.ts"

const energy = 50

// uGearsHandlersMess.pas:4704 flies away after the hog let go
function doStepBirdyDisappear(Gear: TGear): void {
  vars.AllInactive = false
  Gear.Pos = 0
  if (Gear.Timer < 2000) {
    Gear.Timer++
  } else {
    DeleteGear(Gear)
  }
}

// switch the birdy over to its flight-away animation
function birdyLeave(Gear: TGear): void {
  Gear.State |= gstAnimation | gsttmpFlag
  Gear.Timer = 0
  Gear.doStep = doStepBirdyDisappear
  vars.CurAmmoGear = null
  vars.isCursorVisible = false
  AfterAttack()
}

// uGearsHandlersMess.pas:4714 thrust of the carried hog (up/left/right)
function birdyThrust(Gear: TGear, HHGear: TGear): void {
  let move = _0_2
  if ((HHGear.Message & gmUp) !== 0) {
    if (!HHGear.dY.isNegative || hwGt(HHGear.Y, hwNeg(_256))) HHGear.dY = hwSub(HHGear.dY, move)
    if (Gear.Health !== BIRDY_ENERGY_INFINITE) Gear.Health -= energy
    Gear.MsgParam |= gmUp
  }
  if ((HHGear.Message & gmLeft) !== 0) move = hwNeg(move)
  if ((HHGear.Message & (gmLeft | gmRight)) !== 0) {
    HHGear.dX = hwAdd(HHGear.dX, hwMul(move, _0_1))
    if (Gear.Health !== BIRDY_ENERGY_INFINITE) Gear.Health -= Math.trunc(energy / 5)
    Gear.MsgParam |= HHGear.Message & (gmLeft | gmRight)
  }
  if (Gear.Health < 0 && Gear.Health !== BIRDY_ENERGY_INFINITE) Gear.Health = 0
}

// uGearsHandlersMess.pas:4714 attack key: lay an egg
function birdyEgg(Gear: TGear, HHGear: TGear): void {
  HHGear.Message &= ~gmAttack
  if (Gear.FlightTime > 0) {
    AddGear(
      hwRound(Gear.X),
      hwRound(Gear.Y) + 32,
      TGearType.gtEgg,
      0,
      hwMul(Gear.dX, _0_5),
      Gear.dY,
      0,
    )
    PlaySound(TSound.sndBirdyLay)
    Gear.FlightTime--
  }
  emit({ type: "caption", text: i18n("Remaining: %1", Gear.FlightTime) })
}

// uGearsHandlersMess.pas:4714 birdy is done when out of energy, hurt, drowned, out of time, landed or attack
function birdyDone(Gear: TGear, HHGear: TGear): boolean {
  return (
    Gear.Health === 0 ||
    HHGear.Damage !== 0 ||
    CheckGearDrowning(HHGear) ||
    vars.TurnTimeLeft === 0 ||
    ((vars.GameTicks & 0x1_ff) === 0 &&
      !HHGear.dY.isNegative &&
      TestCollisionYwithGear(HHGear, 1) !== 0) ||
    (Gear.Message & gmAttack) !== 0
  )
}

// uGearsHandlersMess.pas:4714 feathers fall when the energy runs low
function birdyFeathers(Gear: TGear): void {
  if ((vars.GameTicks & 0xff) !== 0 || Gear.Health >= 500) return
  if (Gear.Health === BIRDY_ENERGY_INFINITE) return
  for (let i = Math.trunc((500 - Gear.Health) / 250); i >= 0; i--) {
    AddVisualGear(hwRound(Gear.X), hwRound(Gear.Y), TVisualGearType.vgtFeather)
  }
}

// uGearsHandlersMess.pas:4714 let the hog fall, birdy flies off
function birdyRelease(Gear: TGear, HHGear: TGear): void {
  HHGear.Message = 0
  HHGear.Active = true
  HHGear.State |= gstMoving
  if (hwLt(HHGear.dY, _0)) {
    Gear.dX = HHGear.dX
    Gear.dY = HHGear.dY
  }
  birdyLeave(Gear)
}

// uGearsHandlersMess.pas:4714
function doStepBirdyFly(Gear: TGear): void {
  const HHGear = Gear.Hedgehog?.Gear
  if (!HHGear) {
    birdyLeave(Gear)
    return
  }
  if (Gear.Pos > 0) {
    Gear.Pos--
  } else if ((HHGear.Message & (gmLeft | gmRight | gmUp)) !== 0) {
    Gear.Pos = 500
  }
  Gear.Tag = HHGear.dX.isNegative ? -1 : 1
  birdyThrust(Gear, HHGear)
  birdyFeathers(Gear)
  if ((HHGear.Message & gmAttack) !== 0) birdyEgg(Gear, HHGear)
  if ((HHGear.Message & (gmUp | gmPrecise | gmLeft | gmRight)) !== 0) Gear.State &= ~gsttmpFlag
  HHGear.Message &= ~(gmUp | gmPrecise | gmLeft | gmRight)
  HHGear.State |= gstMoving
  Gear.X = HHGear.X
  Gear.Y = hwSub(HHGear.Y, int2hwFloat(32))
  if (vars.CurrentTeam?.ExtDriven !== true) vars.FollowGear = HHGear
  if ((Gear.State & gsttmpFlag) === 0 || hwLt(HHGear.dY, _0)) doStepHedgehogMoving(HHGear)
  if (birdyDone(Gear, HHGear)) birdyRelease(Gear, HHGear)
}

// uGearsHandlersMess.pas:4831 sinks down to the hog
function doStepBirdyDescend(Gear: TGear): void {
  if (Gear.Timer > 0) Gear.Timer--
  const HHGear = Gear.Hedgehog?.Gear
  if (!HHGear || (HHGear.State & gstHHDriven) === 0) {
    Gear.Hedgehog = null
    birdyLeave(Gear)
    return
  }
  HHGear.Message &= ~(gmUp | gmPrecise | gmLeft | gmRight)
  if (Math.abs(hwRound(hwSub(HHGear.Y, Gear.Y))) > 32) {
    if (Gear.Timer === 0) Gear.Y = hwAdd(Gear.Y, _0_1)
  } else if (Gear.Timer === 0) {
    Gear.doStep = doStepBirdyFly
    HHGear.dY = hwNeg(_0_2)
  }
}

// uGearsHandlersMess.pas:4864 fly-in animation
function doStepBirdyAppear(Gear: TGear): void {
  Gear.Pos = 0
  if (Gear.Timer < 2000) {
    Gear.Timer++
  } else {
    Gear.Timer = 500
    Gear.dX = _0
    Gear.dY = _0
    Gear.State &= ~gstAnimation
    Gear.doStep = doStepBirdyDescend
  }
}

// uGearsHandlersMess.pas:4879
export function doStepBirdy(Gear: TGear): void {
  Gear.State |= gstAnimation
  Gear.doStep = doStepBirdyAppear
  const HHGear = vars.CurrentHedgehog?.Gear
  if (!HHGear) {
    DeleteGear(Gear)
    return
  }
  Gear.Tag = HHGear.dX.isNegative ? -1 : 1
  Gear.Pos = 0
  vars.AllInactive = false
  vars.FollowGear = HHGear
  HHGear.State &= ~gstAttacking
  HHGear.Message &= ~(gmAttack | gmUp | gmPrecise | gmLeft | gmRight)
}

// uGearsHandlersMess.pas:4909
export function doStepEggWork(Gear: TGear): void {
  vars.AllInactive = false
  doStepFallingGear(Gear)
  CalcRotationDirAngle(Gear)
  if ((Gear.State & gstCollision) === 0) return
  doMakeExplosion(hwRound(Gear.X), hwRound(Gear.Y), Gear.Boom, Gear.Hedgehog, EXPLPoisoned)
  PlaySound(TSound.sndEggBreak)
  const x = hwRound(Gear.X)
  const y = hwRound(Gear.Y)
  AddVisualGear(x, y, TVisualGearType.vgtEgg)
  const vg = AddVisualGear(x, y, TVisualGearType.vgtEgg)
  if (vg) vg.Frame = 2
  for (let i = 10; i >= 0; i--) {
    const dust = AddVisualGear(
      x - 3 + visualRandom(6),
      y - 3 + visualRandom(6),
      TVisualGearType.vgtDust,
    )
    if (dust) dust.dX += (Gear.dX.Round * 4_294_967_296 + Gear.dX.Frac) / 21_474_836_480
  }
  DeleteGear(Gear)
}

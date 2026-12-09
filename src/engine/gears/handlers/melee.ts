// Port of uGearsHandlersMess.pas: melee weapons (fire punch, baseball bat; whip/hammer follow).
import {
  ClearHitOrder,
  ClearProximityCache,
  DeleteCI,
  RefillProximityCache,
} from "../../collisions.ts"
import { cHHRadius, gmDestroy, gstMoving, gstNoDamage, lfIndestructible } from "../../consts.ts"
import { emit, PlaySound } from "../../events.ts"
import { hwAdd, type hwFloat, hwRound, hwSub, int2hwFloat, SignAs } from "../../fixed.ts"
import { _0, _0_3, _0_5, _0_9, _0_45, _1, _6, cLittle } from "../../fixedConsts.ts"
import { CheckLandValue, DrawTunnel } from "../../land/graphics.ts"
import { GetRandom } from "../../random.ts"
import { TSound } from "../../types.ts"
import { vars } from "../../variables.ts"
import type { TGear, THedgehog } from "../gear.ts"
import { AfterAttack } from "../hedgehog.ts"
import { DeleteGear } from "../list.ts"
import { AmmoShoveCache } from "../utils.ts"

function tunnel(X: hwFloat, Y: hwFloat, ticks: number, halfWidth: number): void {
  for (const rect of DrawTunnel(X, Y, _0_5, _0, ticks, halfWidth)) {
    emit({ type: "landChanged", rect })
  }
}

// uGearsHandlersMess.pas doStepFirePunchWork
export function doStepFirePunchWork(Gear: TGear): void {
  vars.AllInactive = false
  if ((Gear.Message & gmDestroy) !== 0) {
    DeleteGear(Gear)
    AfterAttack()
    return
  }
  const HHGear = (Gear.Hedgehog as THedgehog).Gear as TGear
  const left = hwSub(HHGear.X, int2hwFloat(cHHRadius))
  if (hwRound(HHGear.Y) <= Gear.Tag - 2) {
    Gear.Tag = hwRound(HHGear.Y)
    tunnel(left, hwSub(HHGear.Y, _1), cHHRadius * 4 + 2, 2)
    HHGear.State |= gstNoDamage
    Gear.Y = HHGear.Y
    AmmoShoveCache(Gear, Gear.Boom, 40)
    HHGear.State &= ~gstNoDamage
  }
  HHGear.dY = hwAdd(HHGear.dY, vars.cGravity)
  if (Gear.Timer > 0) Gear.Timer--
  if (!HHGear.dY.isNegative || Gear.Timer === 0) {
    HHGear.State |= gstMoving
    ClearHitOrder()
    ClearProximityCache()
    DeleteGear(Gear)
    AfterAttack()
    return
  }
  const ny = hwRound(hwAdd(hwAdd(HHGear.Y, HHGear.dY), SignAs(_6, Gear.dY)))
  if (CheckLandValue(hwRound(HHGear.X), ny, lfIndestructible)) {
    HHGear.Y = hwAdd(HHGear.Y, HHGear.dY)
  }
  if (Gear.Timer % 200 === 0) RefillProximityCache(Gear, 300)
}

// uGearsHandlersMess.pas doStepFirePunch
export function doStepFirePunch(Gear: TGear): void {
  vars.AllInactive = false
  const hh = Gear.Hedgehog as THedgehog
  const HHGear = hh.Gear as TGear
  DeleteCI(HHGear)
  HHGear.dX = SignAs(cLittle, Gear.dX)
  HHGear.dY = hwSub(_0, _0_3)
  ClearHitOrder()
  RefillProximityCache(Gear, 300)
  Gear.X = HHGear.X
  Gear.dX = SignAs(_0_45, Gear.dX)
  Gear.dY = hwSub(_0, _0_9)
  Gear.doStep = doStepFirePunchWork
  tunnel(hwSub(HHGear.X, int2hwFloat(cHHRadius)), hwAdd(HHGear.Y, _1), cHHRadius * 4, 5)
  PlaySound(TSound.sndFirePunch1 + GetRandom(6), hh.Team.voicepack)
}

// uGearsHandlersMess.pas doStepIdle
export function doStepIdle(Gear: TGear): void {
  vars.AllInactive = false
  Gear.Timer--
  if (Gear.Timer === 0) {
    DeleteGear(Gear)
    AfterAttack()
  }
}

// uGearsHandlersMess.pas doStepShover (baseball bat)
export function doStepShover(Gear: TGear): void {
  Gear.Timer--
  if (Gear.Timer === 0) {
    Gear.Tag++
    Gear.Timer = 50
    if (Gear.Tag === 3) {
      ClearHitOrder()
      RefillProximityCache(Gear, 100)
    }
  }
  if (Gear.Tag === 3) {
    const HHGear = (Gear.Hedgehog as THedgehog).Gear as TGear
    HHGear.State |= gstNoDamage
    DeleteCI(HHGear)
    AmmoShoveCache(Gear, Gear.Boom, 115)
    HHGear.State = (HHGear.State & ~gstNoDamage) | gstMoving
  } else if (Gear.Tag === 4) {
    ClearHitOrder()
    ClearProximityCache()
    Gear.Timer = 250
    Gear.doStep = doStepIdle
  }
}

// Port of uGearsHandlersMess.pas: RC plane (steered with left/right, drops air bombs with attack).
import { i18n } from "../../../data/i18n.ts"
import {
  EXPLAutoSound,
  gfInfAttack,
  gmAttack,
  gmLeft,
  gmLJump,
  gmRight,
  gstCollision,
  gstHHDriven,
  gstNotKickable,
  gsttmpFlag,
} from "../../consts.ts"
import { emit, PlayMusicSound, StopMusicSound, StopSoundChan } from "../../events.ts"
import { AngleCos, AngleSin, hwAdd, hwMul, hwNeg, hwRound, hwSign, SignAs } from "../../fixed.ts"
import { _0_5, _0_25, _1 } from "../../fixedConsts.ts"
import { landState } from "../../land/land.ts"
import { GetRandomf } from "../../random.ts"
import { TGearType, TSound, TVisualGearType, TWorldEdge } from "../../types.ts"
import { vars } from "../../variables.ts"
import { AddVisualGear } from "../../visual/visualGears.ts"
import { PickUp } from "../crates.ts"
import type { TGear } from "../gear.ts"
import { AfterAttack } from "../hedgehog.ts"
import { AddGear, DeleteGear } from "../list.ts"
import {
  CheckCollision,
  CheckGearDrowning,
  CheckGearNear,
  doMakeExplosion,
  WorldWrap,
} from "../utils.ts"

const cAngleSpeed = 3

// uGearsHandlersMess.pas:4370 world edge handling: mirror or rotate the heading
function planeWrap(Gear: TGear): void {
  if (!WorldWrap(Gear)) return
  if (landState.WorldEdge === TWorldEdge.weBounce) {
    Gear.Angle = 4096 - Gear.Angle
  } else if (landState.WorldEdge === TWorldEdge.weSea) {
    if (Gear.Angle < 2048) Gear.Angle = 4096 - Gear.Angle
    Gear.Angle = (Gear.Angle + 1024) % 4096
  }
}

// uGearsHandlersMess.pas:4370 turn: returns true when the heading changed
function planeSteer(Gear: TGear, HHGear: TGear | null): boolean {
  if (HHGear === null || (HHGear.State & gstHHDriven) === 0 || Gear.Timer === 0) {
    if (Gear.Angle > 2048) {
      Gear.Angle--
      return true
    }
    if (Gear.Angle < 2048) {
      Gear.Angle++
      return true
    }
    return false
  }
  let changed = false
  if ((Gear.Message & gmLeft) !== 0) {
    changed = true
    Gear.Angle = (Gear.Angle + (4096 - cAngleSpeed)) % 4096
  }
  if ((Gear.Message & gmRight) !== 0) {
    changed = true
    Gear.Angle = (Gear.Angle + cAngleSpeed) % 4096
  }
  return changed
}

// uGearsHandlersMess.pas:4370 heading -> velocity
function planeVelocity(Gear: TGear): void {
  const neg = Gear.Angle > 2048
  const trueAngle = neg ? 4096 - Gear.Angle : Gear.Angle
  Gear.dX = hwMul(SignAs(AngleSin(trueAngle), { ...Gear.dX, isNegative: neg }), _0_25)
  Gear.dY = hwMul(AngleCos(trueAngle), hwNeg(_0_25))
}

// uGearsHandlersMess.pas:4370 attack key: drop an air bomb
function planeBomb(Gear: TGear, HHGear: TGear): void {
  if (Gear.Health !== 0) {
    HHGear.Message &= ~gmAttack
    AddGear(
      hwRound(Gear.X),
      hwRound(Gear.Y),
      TGearType.gtAirBomb,
      0,
      hwMul(Gear.dX, _0_5),
      hwMul(Gear.dY, _0_5),
      0,
    )
    Gear.Health--
  }
  emit({ type: "caption", text: i18n("Remaining: %1", Gear.Health) })
}

// uGearsHandlersMess.pas:4370 crash: explosion, 32 flames
function planeCrash(Gear: TGear): void {
  doMakeExplosion(hwRound(Gear.X), hwRound(Gear.Y), Gear.Boom, Gear.Hedgehog, EXPLAutoSound)
  for (let i = 0; i < 16; i++) {
    const dX = hwMul(hwMul(AngleCos(i * 64), _0_5), hwAdd(GetRandomf(), _1))
    const dY = hwMul(hwMul(AngleSin(i * 64), _0_5), hwAdd(GetRandomf(), _1))
    AddGear(hwRound(Gear.X), hwRound(Gear.Y), TGearType.gtFlame, 0, dX, dY, 0)
    AddGear(hwRound(Gear.X), hwRound(Gear.Y), TGearType.gtFlame, 0, dX, hwNeg(dY), 0)
  }
}

// uGearsHandlersMess.pas:4370 plane gone: give the turn back (14 s grace)
function planeEnd(Gear: TGear, HHGear: TGear | null, crashed: boolean): void {
  vars.InCinematicMode = false
  StopSoundChan(Gear.SoundChannel)
  StopMusicSound(TSound.sndRideOfTheValkyries)
  if (crashed) {
    planeCrash(Gear)
    // after the explosion: the hog stays unkickable by its own plane's blast
    if (HHGear !== null) HHGear.State &= ~gstNotKickable
    DeleteGear(Gear)
  }
  AfterAttack()
  vars.CurAmmoGear = null
  if ((landState.GameFlags & gfInfAttack) === 0) {
    if (vars.TagTurnTimeLeft === 0) vars.TagTurnTimeLeft = vars.TurnTimeLeft
    vars.TurnTimeLeft = 14 * 125
  }
  if (HHGear !== null) HHGear.Message = 0
}

// uGearsHandlersMess.pas:4468 long jump: Ride of the Valkyries + cinematic mode, once per flight
function planeValkyries(Gear: TGear, HHGear: TGear): void {
  if ((HHGear.Message & gmLJump) === 0 || (Gear.State & gsttmpFlag) !== 0) return
  Gear.State |= gsttmpFlag
  PlayMusicSound(TSound.sndRideOfTheValkyries)
  vars.InCinematicMode = true
}

// uGearsHandlersMess.pas:4370
function doStepRCPlaneWork(Gear: TGear): void {
  planeWrap(Gear)
  vars.AllInactive = false
  const HHGear = Gear.Hedgehog?.Gear ?? null
  vars.FollowGear = Gear
  if (Gear.Timer > 0) {
    if (Gear.Timer === 1) {
      StopSoundChan(Gear.SoundChannel)
      Gear.SoundChannel = -1
    }
    Gear.Timer--
  }
  if (planeSteer(Gear, HHGear)) planeVelocity(Gear)
  Gear.X = hwAdd(Gear.X, Gear.dX)
  Gear.Y = hwAdd(Gear.Y, Gear.dY)
  if ((vars.GameTicks & 0xff) === 0) {
    const kind = Gear.Timer < 3500 ? TVisualGearType.vgtEvilTrace : TVisualGearType.vgtSmokeTrace
    AddVisualGear(hwRound(Gear.X), hwRound(Gear.Y), kind)
  }
  if (HHGear !== null && (HHGear.Message & gmAttack) !== 0) planeBomb(Gear, HHGear)
  if (HHGear !== null) planeValkyries(Gear, HHGear)
  const t = CheckGearNear(Gear, TGearType.gtCase, 36, 36)
  if (t !== null && HHGear !== null) PickUp(HHGear, t)
  CheckCollision(Gear)
  const crashed = (Gear.State & gstCollision) !== 0
  if (crashed || CheckGearDrowning(Gear)) planeEnd(Gear, HHGear, crashed)
}

// uGearsHandlersMess.pas:4520
export function doStepRCPlane(Gear: TGear): void {
  const HHGear = Gear.Hedgehog?.Gear
  if (!HHGear) return
  HHGear.Message = 0
  HHGear.State |= gstNotKickable
  Gear.Angle = HHGear.Angle
  Gear.Tag = hwSign(HHGear.dX)
  if (HHGear.dX.isNegative) Gear.Angle = 4096 - Gear.Angle
  Gear.doStep = doStepRCPlaneWork
}

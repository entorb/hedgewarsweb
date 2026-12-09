// Port of uGearsHandlersMess.pas: thrown/launched projectiles (bazooka shell; grenades,
// mortar, cluster bomb … follow here).
import { EXPLAutoSound, gfMoreWind, gstCollision, gstLoser, gstMoving } from "../../consts.ts"
import { PlaySound, visualRandom } from "../../events.ts"
import { Distance, hwAdd, hwDivI, type hwFloat, hwLt, hwMul, hwRound, hwSub } from "../../fixed.ts"
import { _0_1, _0_2, _0_03, _0_08, _3 } from "../../fixedConsts.ts"
import { landState } from "../../land/land.ts"
import { GetRandom, GetRandomf, rndSign } from "../../random.ts"
import { TGearType, THogEffect, TSound, TVisualGearType } from "../../types.ts"
import { vars } from "../../variables.ts"
import { AddVisualGear } from "../../visual/visualGears.ts"
import type { TGear } from "../gear.ts"
import { AddGear, DeleteGear } from "../list.ts"
import { CalcRotationDirAngle, doMakeExplosion } from "../utils.ts"
import { doStepFallingGear } from "./falling.ts"

// uGearsHandlersMess.pas:772
export function doStepShell(Gear: TGear): void {
  vars.AllInactive = false
  if ((landState.GameFlags & gfMoreWind) === 0) Gear.dX = hwAdd(Gear.dX, vars.cWindSpeed)
  doStepFallingGear(Gear)
  if ((Gear.State & gstCollision) !== 0) {
    doMakeExplosion(hwRound(Gear.X), hwRound(Gear.Y), Gear.Boom, Gear.Hedgehog, EXPLAutoSound)
    DeleteGear(Gear)
    return
  }
  if ((vars.GameTicks & 0x3f) === 0)
    AddVisualGear(hwRound(Gear.X), hwRound(Gear.Y), TVisualGearType.vgtSmokeTrace)
}

// the hog's voice line when a grenade lands near it (uGearsHandlersMess.pas:204 tail)
function worryVoice(gi: TGear, d: number, r: number, gearType: TGearType): void {
  const vp = gi.Hedgehog?.Team.voicepack
  if (gearType === TGearType.gtGrenade && visualRandom(2) === 0) {
    PlaySound(TSound.sndGrenade, vp)
  } else if (d <= Math.trunc(r / 2)) {
    PlaySound(TSound.sndUhOh, vp)
  } else {
    PlaySound(visualRandom(3) === 0 ? TSound.sndWhatThe : TSound.sndNooo, vp)
  }
}

// the active hog yelps (voice only)
function worryCurrentHog(gi: TGear): void {
  const vp = gi.Hedgehog?.Team.voicepack
  if (gi.FlightTime !== 0) {
    PlaySound(visualRandom(4) === 0 ? TSound.sndWhatThe : TSound.sndOops, vp)
    return
  }
  const lines = [TSound.sndWhatThe, TSound.sndOops, TSound.sndRunAway, TSound.sndRunAway]
  PlaySound(lines[visualRandom(4)] as TSound, vp)
}

// uGearsHandlersMess.pas:204 hogs near a ticking bomb panic (sound + turn away)
function makeHogsWorry(x: hwFloat, y: hwFloat, r: number, gearType: TGearType): void {
  for (let gi = vars.GearsList; gi !== null; gi = gi.NextGear) {
    if (gi.Kind !== TGearType.gtHedgehog) continue
    const hh = gi.Hedgehog
    const d = r - hwRound(Distance(hwSub(gi.X, x), hwSub(gi.Y, y)))
    if (d <= 1 || hh?.Effects[THogEffect.heInvulnerable] !== 0) continue
    if (GetRandom(2) !== 0) continue
    if (vars.CurrentHedgehog?.Gear === gi) {
      worryCurrentHog(gi)
      continue
    }
    if ((gi.State & gstMoving) === 0 && hh.Effects[THogEffect.heFrozen] === 0) {
      gi.dX = { ...gi.dX, isNegative: hwLt(x, gi.X) } // dX.isNegative := X < gi^.X
      gi.State |= gstLoser
    }
    worryVoice(gi, d, r, gearType)
  }
}

// uGearsHandlersMess.pas:586 timeout: explosion + spawn per kind (grenade; cluster below)
function bombTimeout(Gear: TGear): void {
  const x = hwRound(Gear.X)
  const y = hwRound(Gear.Y)
  const gdX = Gear.dX
  doMakeExplosion(x, y, Gear.Boom, Gear.Hedgehog, EXPLAutoSound)
  if (Gear.Kind !== TGearType.gtClusterBomb) return
  for (let i = 0; i <= 4; i++) {
    const dX = hwAdd(rndSign(hwMul(GetRandomf(), _0_1)), hwDivI(gdX, 5))
    const dY = hwMul(hwSub(GetRandomf(), _3), _0_08)
    vars.FollowGear = AddGear(x, y, TGearType.gtCluster, 0, dX, dY, 25)
  }
}

// uGearsHandlersMess.pas:572 grenade, cluster bomb (rest of the kinds follow with their weapons)
export function doStepBomb(Gear: TGear): void {
  vars.AllInactive = false
  doStepFallingGear(Gear)
  Gear.Timer--
  if (Gear.Timer === 1000) makeHogsWorry(Gear.X, Gear.Y, Gear.Boom, Gear.Kind)
  if (Gear.Timer === 0) {
    bombTimeout(Gear)
    DeleteGear(Gear)
    return
  }
  CalcRotationDirAngle(Gear)
}

// uGearsHandlersMess.pas:754 cluster bomb fragment
export function doStepCluster(Gear: TGear): void {
  vars.AllInactive = false
  doStepFallingGear(Gear)
  if ((Gear.State & gstCollision) !== 0) {
    doMakeExplosion(hwRound(Gear.X), hwRound(Gear.Y), Gear.Boom, Gear.Hedgehog, EXPLAutoSound)
    DeleteGear(Gear)
    return
  }
  if ((vars.GameTicks & 0x1f) === 0)
    AddVisualGear(hwRound(Gear.X), hwRound(Gear.Y), TVisualGearType.vgtSmokeTrace)
}

// uGearsHandlersMess.pas:3559 mortar: explodes into 5 cluster fragments flung back along the shot
export function doStepMortar(Gear: TGear): void {
  vars.AllInactive = false
  const gdX = hwMul({ ...Gear.dX, isNegative: !Gear.dX.isNegative }, _0_2)
  const gdY = hwMul({ ...Gear.dY, isNegative: !Gear.dY.isNegative }, _0_2)
  doStepFallingGear(Gear)
  if ((Gear.State & gstCollision) !== 0) {
    doMakeExplosion(hwRound(Gear.X), hwRound(Gear.Y), Gear.Boom, Gear.Hedgehog, EXPLAutoSound)
    for (let i = 0; i <= 4; i++) {
      const dX = hwAdd(gdX, hwMul(rndSign(GetRandomf()), _0_03))
      const dY = hwAdd(gdY, hwMul(rndSign(GetRandomf()), _0_03))
      AddGear(hwRound(Gear.X), hwRound(Gear.Y), TGearType.gtCluster, 0, dX, dY, 25)
    }
    DeleteGear(Gear)
    return
  }
  if ((vars.GameTicks & 0x3f) === 0)
    AddVisualGear(hwRound(Gear.X), hwRound(Gear.Y), TVisualGearType.vgtSmokeTrace)
}

// uGearsHandlersMess.pas:2347 dynamite: fuse ticks, Tag drives the burning-fuse sprite
export function doStepDynamite(Gear: TGear): void {
  doStepFallingGear(Gear)
  vars.AllInactive = false
  if (Gear.Timer % 166 === 0) Gear.Tag++
  if (Gear.Timer === 1000) makeHogsWorry(Gear.X, Gear.Y, 75, Gear.Kind)
  if (Gear.Timer === 0) {
    doMakeExplosion(hwRound(Gear.X), hwRound(Gear.Y), Gear.Boom, Gear.Hedgehog, EXPLAutoSound)
    DeleteGear(Gear)
    return
  }
  Gear.Timer--
}

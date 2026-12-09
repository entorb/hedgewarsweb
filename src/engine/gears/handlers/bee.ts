// Port of uGearsHandlersMess.pas: bee (flies to the target point, then homes in on it).

import { CheckCoordInWater } from "../../collisions.ts"
import {
  EXPLAutoSound,
  gmAttack,
  gstAttacking,
  gstCollision,
  gstDrowning,
  gstSubmersible,
} from "../../consts.ts"
import { LoopSound, StopSoundChan, visualRandom } from "../../events.ts"
import { Distance, hwAdd, hwDiv, hwMul, hwMulI, hwRound } from "../../fixed.ts"
import { _0_000064 } from "../../fixedConsts.ts"
import { TSound, TSprite, TVisualGearType } from "../../types.ts"
import { vars } from "../../variables.ts"
import { AddVisualGear } from "../../visual/visualGears.ts"
import type { TGear } from "../gear.ts"
import { DeleteGear } from "../list.ts"
import {
  AddSplashForGear,
  CheckCollision,
  CheckGearDrowning,
  doMakeExplosion,
  HomingWrap,
  WorldWrap,
} from "../utils.ts"
import { doStepFallingGear } from "./falling.ts"

// uGearsHandlersMess.pas:1140 (doStepBeeWork) 32 flower sparks when the bee explodes
function beeFlowers(Gear: TGear): void {
  for (let i = 0; i < 32; i++) {
    const flower = AddVisualGear(hwRound(Gear.X), hwRound(Gear.Y), TVisualGearType.vgtStraightShot)
    if (flower === null) continue
    flower.Scale = 0.75
    flower.dX = 0.001 * visualRandom(200)
    flower.dY = 0.001 * visualRandom(200)
    if (visualRandom(2) === 0) flower.dX = -flower.dX
    if (visualRandom(2) === 0) flower.dY = -flower.dY
    flower.FrameTicks = visualRandom(250) + 250
    flower.State = TSprite.sprTargetBee
  }
}

// uGearsHandlersMess.pas:1139 steer towards the target every 16 ticks, keeping the launch speed
function steerBee(Gear: TGear, gX: number, gY: number): void {
  if ((Gear.Timer & 0xf) !== 0) return
  if ((Gear.Timer & 0x3f) === 0) AddVisualGear(gX, gY, TVisualGearType.vgtBeeTrace)
  Gear.dX = hwAdd(Gear.dX, hwMulI(_0_000064, Gear.Target.X - gX))
  Gear.dY = hwAdd(Gear.dY, hwMulI(_0_000064, Gear.Target.Y - gY))
  // speed must not exceed the original one (stored in Friction)
  const t = hwDiv(Gear.Friction, Distance(Gear.dX, Gear.dY))
  Gear.dX = hwMul(Gear.dX, t)
  Gear.dY = hwMul(Gear.dY, t)
}

function beeSound(Gear: TGear, underwater: boolean): void {
  StopSoundChan(Gear.SoundChannel)
  Gear.SoundChannel = LoopSound(underwater ? TSound.sndBeeWater : TSound.sndBee)
}

// uGearsHandlersMess.pas:1146
function doStepBeeWork(Gear: TGear): void {
  if (WorldWrap(Gear)) HomingWrap(Gear)
  vars.AllInactive = false
  const gX = hwRound(Gear.X)
  const gY = hwRound(Gear.Y)
  const uw = Gear.Tag !== 0 // was bee underwater last tick?
  const nuw = CheckCoordInWater(gX, gY + Gear.Radius)
  if (nuw !== uw) {
    if (Gear.Timer !== 5000) AddSplashForGear(Gear, false)
    beeSound(Gear, nuw)
    Gear.Tag = nuw ? 1 : 0
  }

  if (Gear.Timer === 0) {
    // no energy? just fall
    doStepFallingGear(Gear)
    if ((Gear.State & gstDrowning) !== 0) StopSoundChan(Gear.SoundChannel) // drowning bee falls silent
  } else {
    steerBee(Gear, gX, gY)
    Gear.X = hwAdd(Gear.X, Gear.dX)
    Gear.Y = hwAdd(Gear.Y, Gear.dY)
  }

  CheckCollision(Gear)
  if ((Gear.State & gstCollision) !== 0) {
    StopSoundChan(Gear.SoundChannel)
    doMakeExplosion(hwRound(Gear.X), hwRound(Gear.Y), Gear.Boom, Gear.Hedgehog, EXPLAutoSound)
    beeFlowers(Gear)
    DeleteGear(Gear)
    return
  }

  if (Gear.Timer > 0) {
    Gear.Timer--
    if (Gear.Timer === 0) {
      Gear.RenderTimer = false // no need to display remaining time anymore
      Gear.State &= ~gstSubmersible // bee can drown when timer reached 0
    }
  }
}

// uGearsHandlersMess.pas:1033
export function doStepBee(Gear: TGear): void {
  vars.AllInactive = false
  Gear.X = hwAdd(Gear.X, Gear.dX)
  Gear.Y = hwAdd(Gear.Y, Gear.dY)
  if (WorldWrap(Gear)) HomingWrap(Gear)
  Gear.dY = hwAdd(Gear.dY, vars.cGravity)
  CheckGearDrowning(Gear)
  CheckCollision(Gear)
  if ((Gear.State & gstCollision) !== 0) {
    doMakeExplosion(hwRound(Gear.X), hwRound(Gear.Y), Gear.Boom, Gear.Hedgehog, EXPLAutoSound)
    DeleteGear(Gear)
    return
  }
  Gear.Timer--
  if (Gear.Timer === 0) {
    const hog = (Gear.Hedgehog as NonNullable<TGear["Hedgehog"]>).Gear as TGear
    hog.Message &= ~gmAttack
    hog.State &= ~gstAttacking
    vars.AttackBar = 0
    Gear.SoundChannel = LoopSound(TSound.sndBee)
    Gear.Timer = 5000
    // save initial speed in otherwise unused Friction variable
    Gear.Friction = Distance(Gear.dX, Gear.dY)
    Gear.doStep = doStepBeeWork
  }
}

// Port of uGearsHandlersMess.pas: air strikes (plane + bombs).
import { CheckCoordInWater } from "../../collisions.ts"
import {
  cAirPlaneSpeed,
  cBombsSpeed,
  EXPLAutoSound,
  gmDestroy,
  gstCollision,
  gstSubmersible,
  gsttmpFlag,
} from "../../consts.ts"
import { LoopSound, PlaySound, StopSoundChan, visualRandom } from "../../events.ts"
import {
  hwAdd,
  hwDiv,
  hwDivI,
  hwGt,
  hwLt,
  hwMul,
  hwMulI,
  hwRound,
  hwSqrt,
  hwSub,
  int2hwFloat,
  isZero,
} from "../../fixed.ts"
import { _0, _2048 } from "../../fixedConsts.ts"
import { landState } from "../../land/land.ts"
import { TGearType, TSound, TVisualGearType, TWorldEdge } from "../../types.ts"
import { vars } from "../../variables.ts"
import { AddVisualGear } from "../../visual/visualGears.ts"
import type { TGear } from "../gear.ts"
import { AfterAttack } from "../hedgehog.ts"
import { AddGear, DeleteGear } from "../list.ts"
import { AddSplashForGear, CalcWorldWrap, doMakeExplosion, WorldWrap } from "../utils.ts"
import { doStepFallingGear } from "./falling.ts"

// bomb kind per plane State: 0 bomb, 1 mine, 2 napalm, 3 drill
const strikeKinds = [
  TGearType.gtAirBomb,
  TGearType.gtMine,
  TGearType.gtNapalmBomb,
  TGearType.gtDrill,
]

const passedTarget = (Gear: TGear): boolean =>
  (Gear.Tag === 1 && !hwLt(Gear.X, Gear.dX)) || (Gear.Tag === -1 && !hwGt(Gear.X, Gear.dX))

// uGearsHandlersMess.pas:3099 drop one bomb of the strike
function airAttackDrop(Gear: TGear): void {
  Gear.Health--
  Gear.FlightTime = 0
  const x = hwRound(Gear.X)
  const y = hwRound(Gear.Y)
  const dX = hwMulI(cBombsSpeed, Gear.Tag)
  const bomb = AddGear(
    x,
    y,
    strikeKinds[Gear.State] ?? TGearType.gtAirBomb,
    Gear.State === 3 ? gsttmpFlag : 0,
    dX,
    _0,
    Gear.State === 3 ? Gear.Timer + 1 : 0,
  )
  vars.FollowGear = bomb
  Gear.dX = hwAdd(Gear.X, int2hwFloat(Gear.Damage * Gear.Tag))
  if (landState.WorldEdge === TWorldEdge.weWrap) {
    Gear.dX = int2hwFloat(CalcWorldWrap(hwRound(Gear.dX), 0))
    if (passedTarget(Gear)) Gear.WDTimer++
  }
  if (bomb && CheckCoordInWater(x, y)) bomb.State |= gstSubmersible
}

// uGearsHandlersMess.pas:3141 smoke or bubbles (visual only)
function airAttackParticles(Gear: TGear): void {
  if ((vars.GameTicks & 0x3f) !== 0) return
  const x = hwRound(Gear.X)
  const y = hwRound(Gear.Y)
  if (CheckCoordInWater(x, y)) {
    for (let i = 1; i <= 3; i++) {
      AddVisualGear(x - 8 + visualRandom(16), y - 8 + visualRandom(16), TVisualGearType.vgtBubble)
    }
    if (visualRandom(2) === 0) AddVisualGear(x + 10, y - 50, TVisualGearType.vgtBubble)
  } else {
    AddVisualGear(x, y, TVisualGearType.vgtSmokeTrace)
  }
}

// uGearsHandlersMess.pas:3157 plane left the map
function airAttackGone(Gear: TGear): boolean {
  const s = landState
  const x = hwRound(Gear.X)
  if (s.WorldEdge === TWorldEdge.weWrap) return Gear.FlightTime >= 4000
  return (
    x - Gear.Radius > Math.max(s.LAND_WIDTH, 4096) + 2048 ||
    x + Gear.Radius < -2048 ||
    (Gear.Message & gmDestroy) > 0
  )
}

// uGearsHandlersMess.pas:3172 splash when the plane enters/leaves water
function airAttackWater(Gear: TGear): void {
  const uw = Gear.Karma !== 0
  const nuw = CheckCoordInWater(hwRound(Gear.X) + Gear.Radius * Gear.Tag, hwRound(Gear.Y))
  if (nuw === uw) return
  const tmp = Gear.dX
  Gear.dX = hwMulI(cAirPlaneSpeed, Gear.Tag)
  AddSplashForGear(Gear, false)
  Gear.dX = tmp
  StopSoundChan(Gear.SoundChannel)
  if (nuw) {
    // underwater engine: silenced right away (fade-out of a fresh loop, like Pascal)
    StopSoundChan(LoopSound(TSound.sndPlaneWater), 4000)
    Gear.SoundChannel = -1
  } else {
    Gear.SoundChannel = LoopSound(TSound.sndPlane)
  }
  Gear.Karma = nuw ? 1 : 0
}

function airAttackEngine(Gear: TGear): void {
  const edge = landState.WorldEdge
  const water = edge === TWorldEdge.weSea
  const fade = edge === TWorldEdge.weWrap ? 500 : 4000
  Gear.SoundChannel = LoopSound(water ? TSound.sndPlaneWater : TSound.sndPlane, fade)
  Gear.Karma = water ? 1 : 0
}

function airAttackFade(Gear: TGear): void {
  if (Gear.SoundChannel === -1 || landState.WorldEdge === TWorldEdge.weSea || Gear.FlightTime <= 20)
    return
  StopSoundChan(Gear.SoundChannel, 4000)
  Gear.SoundChannel = -1
}

// uGearsHandlersMess.pas:3099
function doStepAirAttackWork(Gear: TGear): void {
  vars.AllInactive = false
  const wrap = landState.WorldEdge === TWorldEdge.weWrap
  if (wrap && WorldWrap(Gear)) Gear.Power++
  Gear.X = hwAdd(Gear.X, hwMulI(cAirPlaneSpeed, Gear.Tag))
  if (Gear.Health > 0 && Gear.Power >= Gear.WDTimer && passedTarget(Gear)) airAttackDrop(Gear)
  if (Gear.Health === 0) Gear.FlightTime++
  airAttackFade(Gear)
  airAttackParticles(Gear)
  if (airAttackGone(Gear)) {
    // fail-safe: instantly stop the sound if it was not faded out before
    StopSoundChan(Gear.SoundChannel)
    Gear.SoundChannel = -1
    if (wrap) AddVisualGear(hwRound(Gear.X), hwRound(Gear.Y), TVisualGearType.vgtBigExplosion)
    DeleteGear(Gear)
    return
  }
  airAttackWater(Gear)
}

// uGearsHandlersMess.pas:3199
export function doStepAirAttack(Gear: TGear): void {
  const s = landState
  const wrap = s.WorldEdge === TWorldEdge.weWrap
  vars.AllInactive = false
  const hh = Gear.Hedgehog
  if (hh?.Gear) PlaySound(TSound.sndIncoming, hh.Team.voicepack)
  AfterAttack()
  vars.CurAmmoGear = null

  // X was stashed by Attack: 0 = cursor facing right (plane flies left to right)
  const fromLeft = isZero(Gear.X)
  Gear.Tag = fromLeft ? 1 : -1
  const wrapOff = Math.max(384, s.LAND_WIDTH >>> 2)
  if (fromLeft) {
    Gear.X = wrap ? int2hwFloat(CalcWorldWrap(Gear.Target.X + wrapOff, 0)) : hwSub(_0, _2048)
  } else {
    Gear.X = int2hwFloat(
      wrap ? CalcWorldWrap(Gear.Target.X - wrapOff, 0) : Math.max(s.LAND_WIDTH, 4096) + 2048,
    )
  }
  Gear.Y = int2hwFloat(s.topY - 300)
  if (wrap) AddVisualGear(hwRound(Gear.X), hwRound(Gear.Y), TVisualGearType.vgtBigExplosion)

  Gear.dX = hwSub(
    int2hwFloat(Gear.Target.X),
    hwDivI(int2hwFloat(Gear.Tag * (Gear.Health - 1) * Gear.Damage), 2),
  )
  const dTargetY = hwSub(int2hwFloat(Gear.Target.Y), Gear.Y)
  if (Gear.State === 2) {
    // napalm: aim so it hits the target (without wind)
    Gear.dX = hwSub(Gear.dX, hwMulI(cBombsSpeed, Gear.Tag * 900))
  } else if (hwGt(dTargetY, _0)) {
    const fall = hwSqrt(hwDiv(hwMulI(dTargetY, 2), vars.cGravity))
    Gear.dX = hwSub(Gear.dX, hwMulI(hwMul(cBombsSpeed, fall), Gear.Tag))
  }
  if (wrap) {
    Gear.dX = int2hwFloat(CalcWorldWrap(hwRound(Gear.dX), 0))
    if (passedTarget(Gear)) Gear.WDTimer = 1
  }
  Gear.doStep = doStepAirAttackWork
  airAttackEngine(Gear)
}

// uGearsHandlersMess.pas:3274
export function doStepAirBomb(Gear: TGear): void {
  vars.AllInactive = false
  doStepFallingGear(Gear)
  if ((Gear.State & gstCollision) !== 0) {
    doMakeExplosion(hwRound(Gear.X), hwRound(Gear.Y), Gear.Boom, Gear.Hedgehog, EXPLAutoSound)
    DeleteGear(Gear)
    return
  }
  if ((vars.GameTicks & 0x3f) === 0) {
    AddVisualGear(hwRound(Gear.X), hwRound(Gear.Y), TVisualGearType.vgtSmokeTrace)
  }
}

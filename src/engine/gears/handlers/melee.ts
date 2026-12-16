// Port of uGearsHandlersMess.pas: melee weapons (fire punch, baseball bat, whip, hammer, seduction, knife).
import {
  AddCI,
  CheckCoordInWater,
  CheckGearsCollision,
  ClearHitOrder,
  ClearProximityCache,
  DeleteCI,
  RefillProximityCache,
  TestCollisionXwithGear,
  TestCollisionYwithGear,
} from "../../collisions.ts"
import {
  cHHRadius,
  EXPLDoNotTouchAny,
  EXPLForceDraw,
  EXPLNoDamage,
  EXPLNoGfx,
  gmDestroy,
  gstCollision,
  gstHHDriven,
  gstMoving,
  gstNoDamage,
  lfAll,
  lfIndestructible,
} from "../../consts.ts"
import { emit, PlaySound, StopSound, visualRandom } from "../../events.ts"
import {
  hwAbs,
  hwAdd,
  hwDiv,
  hwDivI,
  type hwFloat,
  hwFloat2Float,
  hwGt,
  hwMul,
  hwMulI,
  hwNeg,
  hwRound,
  hwSign,
  hwSqr,
  hwSub,
  int2hwFloat,
  SignAs,
} from "../../fixed.ts"
import {
  _0,
  _0_3,
  _0_5,
  _0_9,
  _0_03,
  _0_45,
  _1,
  _1_9,
  _6,
  _25,
  _50,
  _450,
  cLittle,
} from "../../fixedConsts.ts"
import { CheckLandValue, DrawHLinesExplosions, DrawTunnel } from "../../land/graphics.ts"
import { landState } from "../../land/land.ts"
import { GetRandom } from "../../random.ts"
import {
  TDamageSource,
  TGearType,
  THogEffect,
  TSound,
  TSprite,
  TVisualGearType,
  TWorldEdge,
} from "../../types.ts"
import { vars } from "../../variables.ts"
import { AddVisualGear } from "../../visual/visualGears.ts"
import type { TGear, THedgehog } from "../gear.ts"
import { AfterAttack } from "../hedgehog.ts"
import { AddGear, DeleteGear } from "../list.ts"
import {
  AmmoShove,
  AmmoShoveCache,
  ApplyDamage,
  CalcRotationDirAngle,
  doMakeExplosion,
  GearsNear,
  SetAllToActive,
} from "../utils.ts"
import { doStepFallingGear } from "./falling.ts"

function tunnel(X: hwFloat, Y: hwFloat, ticks: number, halfWidth: number): void {
  for (const rect of DrawTunnel(X, Y, _0_5, _0, ticks, halfWidth)) {
    emit({ type: "landChanged", rect })
  }
}

// uGearsHandlersMess.pas:2941 doStepFirePunchWork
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

// uGearsHandlersMess.pas:2984 doStepFirePunch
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
  PlaySound((TSound.sndFirePunch1 + GetRandom(6)) as TSound, hh.Team.voicepack)
}

// uGearsHandlersMess.pas:2653 doStepIdle
export function doStepIdle(Gear: TGear): void {
  vars.AllInactive = false
  Gear.Timer--
  if (Gear.Timer === 0) {
    DeleteGear(Gear)
    AfterAttack()
  }
}

// uGearsHandlersMess.pas:2665 doStepShover (baseball bat)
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

// uGearsHandlersMess.pas:2701 doStepWhip
export function doStepWhip(Gear: TGear): void {
  const HHGear = (Gear.Hedgehog as THedgehog).Gear as TGear
  HHGear.State |= gstNoDamage
  DeleteCI(HHGear)
  ClearHitOrder()
  RefillProximityCache(Gear, 100)
  for (let i = 0; i <= 3; i++) {
    AddVisualGear(
      hwRound(Gear.X) + hwSign(Gear.dX) * (10 + 6 * i),
      hwRound(Gear.Y) + 12 + visualRandom(6),
      TVisualGearType.vgtDust,
    )
    AmmoShoveCache(Gear, Gear.Boom, 25)
    Gear.X = hwAdd(Gear.X, hwMulI(Gear.dX, 5))
  }
  ClearHitOrder()
  ClearProximityCache()
  HHGear.State = (HHGear.State & ~gstNoDamage) | gstMoving
  Gear.Timer = 250
  Gear.doStep = doStepIdle
}

const hammerMask = EXPLNoDamage | EXPLDoNotTouchAny | EXPLNoGfx | EXPLForceDraw

// uGearsHandlersMess.pas:6083 doStepHammerHitWork (dust strips + carving under the hit gear)
function hammerCarve(Gear: TGear, HitGear: TGear): void {
  const hog = Gear.Hedgehog
  const y = hwRound(Gear.Y)
  AddVisualGear(hwRound(Gear.X) - 5 + visualRandom(10), y + 12, TVisualGearType.vgtDust)
  let i = hwRound(Gear.X) - HitGear.Radius + 2
  const ei = hwRound(Gear.X) + HitGear.Radius - 2
  for (let j = 1; j <= 4; j++) doMakeExplosion(i - GetRandom(5), y + 6 * j, 3, hog, hammerMask)
  for (let j = 1; j <= 4; j++) doMakeExplosion(ei + GetRandom(5), y + 6 * j, 3, hog, hammerMask)
  for (; i <= ei; i++) {
    for (let j = 1; j <= 11; j++) doMakeExplosion(i, y + 3 * j, 3, hog, hammerMask)
  }
  const nx = hwRound(hwAdd(hwAdd(Gear.X, Gear.dX), SignAs(_6, Gear.dX)))
  if (CheckLandValue(nx, hwRound(hwAdd(Gear.Y, _1_9)), lfIndestructible)) {
    Gear.Y = hwAdd(Gear.Y, _1_9)
  }
}

// uGearsHandlersMess.pas:6083 doStepHammerHitWork
export function doStepHammerHitWork(Gear: TGear): void {
  vars.AllInactive = false
  const HitGear = Gear.LinkedGear
  Gear.Timer--
  if (HitGear === null || Gear.Timer === 0 || (Gear.Message & gmDestroy) !== 0) {
    DeleteGear(Gear)
    return
  }
  if (Gear.Timer % 5 === 0) hammerCarve(Gear, HitGear)
  if (TestCollisionYwithGear(Gear, 1) !== 0) {
    Gear.dY = _0
    HitGear.dX = SignAs(cLittle, HitGear.dX)
    HitGear.dY = _0
  } else if (CheckCoordInWater(hwRound(Gear.X), hwRound(Gear.Y))) {
    Gear.Timer = 1
  }
  HitGear.X = Gear.X
  HitGear.Y = Gear.Y
  HitGear.dY = SignAs(cLittle, HitGear.dY)
  HitGear.Active = true
}

// uGearsHandlersMess.pas:6135 doStepHammerHit
export function doStepHammerHit(Gear: TGear): void {
  const HHGear = (Gear.Hedgehog as THedgehog).Gear as TGear
  const ar: { Left: number; Right: number }[] = []
  for (let y = hwRound(Gear.Y) - cHHRadius * 2; y < hwRound(Gear.Y); y += 2) {
    const Left = hwRound(Gear.X) - Gear.Radius - GetRandom(2)
    const Right = hwRound(Gear.X) + Gear.Radius + GetRandom(2)
    ar.push({ Left, Right })
  }
  emit({
    type: "landChanged",
    rect: DrawHLinesExplosions(ar, 3, hwRound(Gear.Y) - cHHRadius * 2, 2, ar.length - 1),
  })
  Gear.dY = HHGear.dY
  DeleteCI(HHGear)
  doStepHammerHitWork(Gear)
  Gear.doStep = doStepHammerHitWork
}

// uGearsHandlersMess.pas:6028 doStepHammer: damage = remaining health div Boom
function hammerHit(Gear: TGear, tmp: TGear): void {
  let dmg = 0
  if (tmp.Kind !== TGearType.gtHedgehog || tmp.Hedgehog?.Effects[THogEffect.heInvulnerable] === 0) {
    dmg = Math.trunc(Math.max(0, tmp.Health - tmp.Damage) / Gear.Boom)
    if (dmg > 0) ApplyDamage(tmp, vars.CurrentHedgehog, dmg, TDamageSource.dsHammer)
    tmp.dY = hwMulI(_0_03, Gear.Boom)
  }
  if (tmp.Kind !== TGearType.gtHedgehog || dmg > 0 || tmp.Health > tmp.Damage) {
    const tmp2 = AddGear(hwRound(tmp.X), hwRound(tmp.Y), TGearType.gtHammerHit, 0, _0, _0, 0)
    tmp2.LinkedGear = tmp
    SetAllToActive()
  }
}

const hammerTargets = new Set<TGearType>([
  TGearType.gtHedgehog,
  TGearType.gtMine,
  TGearType.gtExplosives,
])

// uGearsHandlersMess.pas:6028 doStepHammer
export function doStepHammer(Gear: TGear): void {
  const HHGear = (Gear.Hedgehog as THedgehog).Gear as TGear
  HHGear.State |= gstNoDamage
  DeleteCI(HHGear)
  HHGear.dY = hwNeg(cLittle)
  HHGear.State |= gstMoving
  const t = CheckGearsCollision(Gear)
  for (let i = 5; i >= 0; i--) {
    AddVisualGear(
      hwRound(Gear.X) - 5 + visualRandom(10),
      hwRound(Gear.Y) + 12,
      TVisualGearType.vgtDust,
    )
  }
  let i = t.Count
  while (i > 0) {
    i--
    const tmp = t.ar[i] as TGear
    if ((tmp.State & gstNoDamage) === 0 && hammerTargets.has(tmp.Kind)) hammerHit(Gear, tmp)
  }
  HHGear.State &= ~gstNoDamage
  Gear.Timer = 250
  Gear.doStep = doStepIdle
}

// uGearsHandlersMess.pas:4039 doStepSeductionWork: pull non-frozen hogs in and fling them up
function seduce(Gear: TGear, hog: TGear): void {
  const hh = hog.Hedgehog as THedgehog
  if (hog === vars.CurrentHedgehog?.Gear || hh.Effects[THogEffect.heFrozen] !== 0) {
    if (hh.Effects[THogEffect.heFrozen] > 255) hh.Effects[THogEffect.heFrozen] = 255
    return
  }
  const pull = hwMul(_50, vars.cGravity)
  const width = int2hwFloat(landState.rightX - landState.leftX)
  const r = int2hwFloat(Gear.Radius)
  let tx = Gear.X
  if (landState.WorldEdge === TWorldEdge.weWrap && hwGt(hwAbs(hwSub(Gear.X, hog.X)), r)) {
    const right = hwAdd(Gear.X, width)
    tx = hwGt(hwAbs(hwSub(right, hog.X)), r) ? hwSub(Gear.X, width) : right
  }
  hog.dX = hwDiv(hwMul(pull, hwSub(tx, hog.X)), _25)
  hog.dY = hwMulI(hwMul(hwNeg(_450), vars.cMaxWindSpeed), 2)
  hog.Active = true
}

// uGearsHandlersMess.pas:4039 doStepSeductionWork
export function doStepSeductionWork(Gear: TGear): void {
  vars.AllInactive = false
  const HHGear = (Gear.Hedgehog as THedgehog).Gear
  if (HHGear !== null && (HHGear.State & gstHHDriven) === 0) {
    StopSound(TSound.sndYoohoo)
    AfterAttack()
    DeleteGear(Gear)
    return
  }
  for (const hog of GearsNear(Gear.X, Gear.Y, TGearType.gtHedgehog, Gear.Radius)) seduce(Gear, hog)
  AfterAttack()
  DeleteGear(Gear)
}

// uGearsHandlersMess.pas:4078 doStepSeductionWear: heart shower (visual only) while Pos = 14
function seductionHeart(Gear: TGear): void {
  const heart = AddVisualGear(hwRound(Gear.X), hwRound(Gear.Y), TVisualGearType.vgtStraightShot)
  if (heart === null) return
  heart.Tint = 0xff_ff_ff_ff
  heart.Angle = 0
  heart.Scale = 1
  heart.tdX = 0
  heart.tdY = 0
  let dx = 0.001 * visualRandom(201)
  let dy = 0.001 * visualRandom(201)
  if (visualRandom(2) === 0) {
    if (dx + dy > 0.2) {
      dy = 0.2 - dy
      dx = 0.2 - dx
    }
    dx += (dx / 0.2) * (0.2 * Math.sin(Math.PI * ((0.2 - dy) / 0.4)) - (0.2 - dy))
    dy = -dy
  } else {
    dy *= 0.3 + 0.7 * Math.sin((Math.PI * dx) / 0.2)
  }
  if (visualRandom(2) === 0) dx = -dx
  heart.dX = dx
  heart.dY = dy
  heart.FrameTicks = visualRandom(750) + 1000
  heart.State = TSprite.sprSeduction
}

// uGearsHandlersMess.pas:4078 doStepSeductionWear
export function doStepSeductionWear(Gear: TGear): void {
  vars.AllInactive = false
  const HHGear = (Gear.Hedgehog as THedgehog).Gear
  if (HHGear !== null && (HHGear.State & gstHHDriven) === 0) {
    StopSound(TSound.sndYoohoo)
    AfterAttack()
    DeleteGear(Gear)
    return
  }
  Gear.Timer++
  if (Gear.Timer > 250) {
    Gear.Timer = 0
    Gear.Pos++
    if (Gear.Pos === 5) PlaySound(TSound.sndYoohoo)
    if (Gear.Pos === 14) PlaySound(TSound.sndKiss)
  }
  if (Gear.Pos === 14 && (vars.GameTicks & 1) === 0) seductionHeart(Gear)
  if (Gear.Pos === 15) Gear.doStep = doStepSeductionWork
}

// uGearsHandlersMess.pas:4146 doStepSeduction
export function doStepSeduction(Gear: TGear): void {
  vars.AllInactive = false
  Gear.doStep = doStepSeductionWear
}

// uGearsHandlersMess.pas:7011 doStepKnife: arm the knife's damage and wear (it may break on hard hits)
function knifeWear(Gear: TGear): void {
  if (Gear.Radius === 4 && Gear.CollisionMask === lfAll) Gear.Radius = 7
  if (
    Gear.Damage > 100 ||
    (Gear.Damage > 30 && GetRandom(Math.max(4, 18 - Math.trunc(Gear.Damage / 10))) < 3)
  ) {
    Gear.CollisionMask = 0
  }
  Gear.Damage = 0
  if (Gear.Timer > 0) Gear.Timer--
}

// uGearsHandlersMess.pas:7011 doStepKnife: stick into the ground and shove what it hit
function knifeStick(Gear: TGear): void {
  if (Gear.Health > 0) PlaySound(Gear.ImpactSound)
  Gear.DirAngle =
    (Math.atan2(hwFloat2Float(Gear.dX), hwFloat2Float(Gear.dY)) * 180) / Math.PI +
    (visualRandom(30) - 15)
  if (Gear.dX.isNegative === Gear.dY.isNegative) Gear.DirAngle -= 90
  Gear.dX = _0
  Gear.dY = _0
  Gear.State = (Gear.State & ~gstMoving) | gstCollision
  Gear.Radius = 16
  if (Gear.Health > 0) AmmoShove(Gear, Gear.Health, 0)
  Gear.Health = 0
  Gear.Timer = 500
  AddCI(Gear)
}

// uGearsHandlersMess.pas:7011 doStepKnife
export function doStepKnife(Gear: TGear): void {
  knifeWear(Gear)
  if ((Gear.State & gstMoving) !== 0 && (Gear.State & gstCollision) === 0) {
    DeleteCI(Gear)
    Gear.Radius = 7
    // used for damage and impact calc
    const speed = hwAdd(hwAbs(Gear.dY), hwAbs(Gear.dX))
    Gear.Health = hwRound(hwSqr(hwDivI(hwMulI(speed, Gear.Boom), 10_000)))
    doStepFallingGear(Gear)
    vars.AllInactive = false
    const a = Gear.DirAngle
    CalcRotationDirAngle(Gear)
    Gear.DirAngle = a + (Gear.DirAngle - a) * 2 * hwSign(Gear.dX) // double rotation
  } else if (Gear.CollisionIndex === -1 && Gear.Timer === 0) {
    knifeStick(Gear)
  } else if ((vars.GameTicks & 0x3f) === 0) {
    const free =
      TestCollisionYwithGear(Gear, -1) === 0 &&
      TestCollisionXwithGear(Gear, 1) === 0 &&
      TestCollisionXwithGear(Gear, -1) === 0 &&
      TestCollisionYwithGear(Gear, 1) === 0
    if (free) Gear.State = (Gear.State & ~gstCollision) | gstMoving
  }
}

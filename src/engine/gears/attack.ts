// Port of uGearsHedgehog.pas Attack: power bar, launch vector, weapon gear per ammo type.
// New weapons: add an entry to `attackCases` (the Pascal `case CurAmmoType of` branch) and,
// when Pascal lists the ammo there, to `followAmmo` / `curAmmoGearAmmo` (already complete).
import { GetCurAmmoEntry } from "../ammos.ts"
import type { TAmmo } from "../ammoz.ts"
import { CheckCoordInWater } from "../collisions.ts"
import { ParseCommand } from "../commands.ts"
import {
  ammoprop_AltAttack,
  ammoprop_AltUse,
  ammoprop_AttackInMove,
  ammoprop_NeedTarget,
  ammoprop_Power,
  ammoprop_SetBounce,
  cHHRadius,
  cMaxPower,
  cMaxTurnTime,
  cPowerDivisor,
  ExtraTime,
  gfInfAttack,
  gmAttack,
  gmLJump,
  gmPrecise,
  gstAttacked,
  gstAttacking,
  gstChooseTarget,
  gstHHDriven,
  gstHHHJump,
  gstMoving,
  gstSubmersible,
  gsttmpFlag,
  gstWait,
  lfCurHogCrate,
  NoPointX,
} from "../consts.ts"
import { PlaySound } from "../events.ts"
import {
  AngleCos,
  AngleSin,
  hwAdd,
  hwDiv,
  hwDivI,
  type hwFloat,
  hwGt,
  hwLt,
  hwMul,
  hwMulI,
  hwNeg,
  hwRound,
  hwSign,
  hwSub,
  int2hwFloat,
  SignAs,
} from "../fixed.ts"
import { _0, _0_5, _0_02, _0_03, _1, _1_5, _1000 } from "../fixedConsts.ts"
import { landState } from "../land/land.ts"
import { AmmoUsed } from "../stats.ts"
import { TAmmoType, TGearType, THogEffect, TSound } from "../types.ts"
import { vars } from "../variables.ts"
import type { TGear, THedgehog } from "./gear.ts"
import { AfterAttack } from "./hedgehog.ts"
import { AddGear } from "./list.ts"
import { IsHogFacingLeft } from "./utils.ts"

const gf = (flag: number): boolean => (landState.GameFlags & flag) !== 0
const ammoz = (a: TAmmoType) => vars.Ammoz[a] as (typeof vars.Ammoz)[number]
const propz = (a: TAmmoType): number => ammoz(a).Ammo.Propz
const hhOf = (g: TGear): THedgehog => g.Hedgehog as THedgehog

// launch data shared by all weapon cases (Pascal locals of Attack)
export interface AttackCtx {
  Gear: TGear
  hh: THedgehog
  CurWeapon: TAmmo
  lx: number // hwRound(lx), GetLaunchX/Y are 0 in 1.0.3
  ly: number
  xx: hwFloat
  yy: hwFloat
  newDx: hwFloat
  newDy: hwFloat
}

// uGearsHedgehog.pas:96 `case CurAmmoType of`: creates the weapon gear (or applies the effect)
const attackCases: Partial<Record<TAmmoType, (c: AttackCtx) => TGear | null>> = {
  [TAmmoType.amBazooka]: (c) => AddGear(c.lx, c.ly, TGearType.gtShell, 0, c.newDx, c.newDy, 0),
  [TAmmoType.amGrenade]: (c) =>
    AddGear(c.lx, c.ly, TGearType.gtGrenade, 0, c.newDx, c.newDy, c.CurWeapon.Timer),
  [TAmmoType.amClusterBomb]: (c) =>
    AddGear(c.lx, c.ly, TGearType.gtClusterBomb, 0, c.newDx, c.newDy, c.CurWeapon.Timer),
  // always full power regardless of the power bar
  [TAmmoType.amMortar]: (c) => {
    PlaySound(TSound.sndMortar)
    const dX = hwDivI(hwMulI(c.xx, cMaxPower), cPowerDivisor)
    const dY = hwDivI(hwMulI(c.yy, cMaxPower), cPowerDivisor)
    return AddGear(c.lx, c.ly, TGearType.gtMortar, 0, dX, dY, 0)
  },
  [TAmmoType.amShotgun]: (c) => {
    PlaySound(TSound.sndShotgunReload)
    return AddGear(c.lx, c.ly, TGearType.gtShotgunShot, 0, hwMul(c.xx, _0_5), hwMul(c.yy, _0_5), 0)
  },
  [TAmmoType.amDEagle]: (c) =>
    AddGear(
      hwRound(hwAdd(c.Gear.X, hwMulI(c.xx, cHHRadius))),
      hwRound(hwAdd(c.Gear.Y, hwMulI(c.yy, cHHRadius))),
      TGearType.gtDEagleShot,
      0,
      hwMul(c.xx, _0_5),
      hwMul(c.yy, _0_5),
      0,
    ),
  [TAmmoType.amFirePunch]: (c) =>
    AddGear(c.lx + hwSign(c.Gear.dX) * 10, c.ly, TGearType.gtFirePunch, 0, c.xx, _0, 0),
  [TAmmoType.amBaseballBat]: (c) => {
    const g = AddGear(
      c.lx + hwSign(c.Gear.dX) * 10,
      c.ly,
      TGearType.gtShover,
      gsttmpFlag,
      hwMul(c.xx, _0_5),
      hwMul(c.yy, _0_5),
      0,
    )
    PlaySound(TSound.sndBaseballBat)
    return g
  },
  // uGearsHedgehog.pas:365
  [TAmmoType.amMine]: (c) =>
    AddGear(
      c.lx + hwSign(c.Gear.dX) * 7,
      c.ly,
      TGearType.gtMine,
      gstWait,
      SignAs(_0_02, c.Gear.dX),
      _0,
      0,
    ),
  // uGearsHedgehog.pas:387
  [TAmmoType.amDynamite]: (c) =>
    AddGear(
      c.lx + hwSign(c.Gear.dX) * 7,
      c.ly,
      TGearType.gtDynamite,
      0,
      SignAs(_0_03, c.Gear.dX),
      _0,
      5000,
    ),
  // uGearsHedgehog.pas:416
  [TAmmoType.amParachute]: (c) => {
    const faceLeft = IsHogFacingLeft(c.Gear)
    const g = AddGear(c.lx, c.ly, TGearType.gtParachute, 0, _0, _0, 0)
    if (faceLeft && g) g.Tag = -1
    PlaySound(TSound.sndParachute)
    return g
  },
  // uGearsHedgehog.pas:364
  [TAmmoType.amRope]: (c) => AddGear(c.lx, c.ly, TGearType.gtRope, 0, c.xx, c.yy, 0),
  // CurWeapon.Pos (girder shape / cursor direction) travels as the new gear's X or State
  [TAmmoType.amGirder]: (c) => AddGear(0, 0, TGearType.gtGirder, c.CurWeapon.Pos, _0, _0, 0),
  [TAmmoType.amRubber]: (c) => {
    const g = AddGear(0, 0, TGearType.gtGirder, c.CurWeapon.Pos, _0, _0, 0)
    if (g) g.AmmoType = TAmmoType.amRubber
    return g
  },
  // Pos (cursor direction) travels as the plane's X
  [TAmmoType.amAirAttack]: (c) => AddGear(c.CurWeapon.Pos, 0, TGearType.gtAirAttack, 0, _0, _0, 0),
  [TAmmoType.amMineStrike]: (c) => AddGear(c.CurWeapon.Pos, 0, TGearType.gtAirAttack, 1, _0, _0, 0),
  [TAmmoType.amTeleport]: (c) => AddGear(c.CurWeapon.Pos, 0, TGearType.gtTeleport, 0, _0, _0, 0),
  // uGearsHedgehog.pas:456
  [TAmmoType.amLowGravity]: () => {
    PlaySound(TSound.sndLowGravity)
    vars.cGravity = vars.cMaxWindSpeed
    vars.cGravityf = 0.000_25
    vars.cLowGravity = true
    return null
  },
  // uGearsHedgehog.pas:462
  [TAmmoType.amExtraDamage]: () => {
    PlaySound(TSound.sndExtraDamage)
    vars.cDamageModifier = _1_5
    return null
  },
  // uGearsHedgehog.pas:470
  [TAmmoType.amExtraTime]: () => {
    PlaySound(TSound.sndExtraTime)
    vars.TurnTimeLeft =
      vars.TurnTimeLeft <= cMaxTurnTime - ExtraTime ? vars.TurnTimeLeft + ExtraTime : cMaxTurnTime
    return null
  },
  // uGearsHedgehog.pas:435
  [TAmmoType.amSwitch]: (c) => AddGear(c.lx, c.ly, TGearType.gtSwitcher, 0, _0, _0, 0),
  [TAmmoType.amSkip]: () => {
    ParseCommand("/skip")
    return null
  },
}

// uGearsHedgehog.pas:250 camera follows the projectile
const followAmmo = new Set<TAmmoType>([
  TAmmoType.amGrenade,
  TAmmoType.amMolotov,
  TAmmoType.amClusterBomb,
  TAmmoType.amGasBomb,
  TAmmoType.amBazooka,
  TAmmoType.amSnowball,
  TAmmoType.amBee,
  TAmmoType.amSMine,
  TAmmoType.amMortar,
  TAmmoType.amWatermelon,
  TAmmoType.amHellishBomb,
  TAmmoType.amDrill,
  TAmmoType.amAirMine,
])

// uGearsHedgehog.pas:258 the weapon gear stays under the hog's control
const curAmmoGearAmmo = new Set<TAmmoType>([
  TAmmoType.amShotgun,
  TAmmoType.amPickHammer,
  TAmmoType.amRope,
  TAmmoType.amDEagle,
  TAmmoType.amSineGun,
  TAmmoType.amSniperRifle,
  TAmmoType.amFirePunch,
  TAmmoType.amWhip,
  TAmmoType.amHammer,
  TAmmoType.amBaseballBat,
  TAmmoType.amParachute,
  TAmmoType.amBlowTorch,
  TAmmoType.amGirder,
  TAmmoType.amTeleport,
  TAmmoType.amSwitch,
  TAmmoType.amRCPlane,
  TAmmoType.amKamikaze,
  TAmmoType.amCake,
  TAmmoType.amSeduction,
  TAmmoType.amBallgun,
  TAmmoType.amJetpack,
  TAmmoType.amBirdy,
  TAmmoType.amFlamethrower,
  TAmmoType.amLandGun,
  TAmmoType.amResurrector,
  TAmmoType.amTardis,
  TAmmoType.amPiano,
  TAmmoType.amIceGun,
  TAmmoType.amAirAttack,
  TAmmoType.amNapalm,
  TAmmoType.amMineStrike,
  TAmmoType.amDrillStrike,
  TAmmoType.amRubber,
  TAmmoType.amMinigun,
])

// uGearsHedgehog.pas:283 may the hog attack right now?
function canAttack(Gear: TGear, hh: THedgehog): boolean {
  const cag = vars.CurAmmoGear
  return (
    (Gear.State & gstHHDriven) !== 0 &&
    (Gear.State & (gstAttacked | gstChooseTarget)) === 0 &&
    ((Gear.State & gstMoving) === 0 ||
      Gear.Power > 0 ||
      hh.CurAmmoType === TAmmoType.amTeleport ||
      (cag !== null && (propz(cag.AmmoType) & ammoprop_AltAttack) !== 0) ||
      (propz(hh.CurAmmoType) & ammoprop_AttackInMove) !== 0) &&
    (vars.TargetPoint.X !== NoPointX || (propz(hh.CurAmmoType) & ammoprop_NeedTarget) === 0)
  )
}

// uGearsHedgehog.pas:296 power bar charge while the attack key is held
function attackCharge(Gear: TGear, hh: THedgehog): void {
  if (Gear.Power === cMaxPower || (propz(hh.CurAmmoType) & ammoprop_Power) === 0) {
    Gear.Message &= ~gmAttack
  } else {
    if (Gear.Power === 0) {
      vars.AttackBar = vars.CurrentTeam?.AttackBar ?? 0
      PlaySound(TSound.sndThrowPowerUp)
    }
    Gear.Power++
  }
}

// uGearsHedgehog.pas:60 alt attack (dropping ammo from rope/parachute/jetpack)
function isAltUse(Gear: TGear, hh: THedgehog): boolean {
  const cag = vars.CurAmmoGear
  return (
    cag !== null &&
    (propz(cag.AmmoType) & ammoprop_AltAttack) !== 0 &&
    (Gear.Message & gmLJump) !== 0 &&
    (propz(hh.CurAmmoType) & ammoprop_AltUse) !== 0
  )
}

const jetpackPrecise = (Gear: TGear): boolean =>
  vars.CurAmmoGear?.AmmoType === TAmmoType.amJetpack && (Gear.Message & gmPrecise) !== 0

// uGearsHedgehog.pas:47-82 launch direction and speed
function launchCtx(Gear: TGear, hh: THedgehog, altUse: boolean): AttackCtx {
  let xx = SignAs(AngleSin(Gear.Angle), Gear.dX)
  const yy = hwNeg(AngleCos(Gear.Angle))
  if ((Gear.State & gstHHHJump) !== 0 && hh.Effects[THogEffect.heArtillery] === 0) xx = hwNeg(xx)
  let newDx: hwFloat
  let newDy: hwFloat
  if (!altUse) {
    newDx = hwDivI(hwMulI(xx, Gear.Power), cPowerDivisor)
    newDy = hwDivI(hwMulI(yy, Gear.Power), cPowerDivisor)
  } else if (jetpackPrecise(Gear)) {
    newDx = hwDivI(hwMulI(xx, cMaxPower), cPowerDivisor)
    newDy = hwDivI(hwMulI(yy, cMaxPower), cPowerDivisor)
  } else {
    newDx = Gear.dX
    newDy = Gear.dY
  }
  const CurWeapon = GetCurAmmoEntry(hh)
  return { Gear, hh, CurWeapon, lx: hwRound(Gear.X), ly: hwRound(Gear.Y), xx, yy, newDx, newDy }
}

// uGearsHedgehog.pas:236-247 alt-use speed and submersible flag
function applyAltUse(c: AttackCtx, newGear: TGear | null, altUse: boolean): void {
  if (altUse && newGear !== null && !jetpackPrecise(c.Gear)) {
    newGear.dX = hwDiv(c.newDx, newGear.Density)
    newGear.dY = hwDiv(c.newDy, newGear.Density)
  }
  if (
    newGear !== null &&
    jetpackPrecise(c.Gear) &&
    CheckCoordInWater(hwRound(c.Gear.X), hwRound(c.Gear.Y))
  ) {
    newGear.State |= gstSubmersible
  }
}

// uGearsHedgehog.pas:250-298 camera, ammo gear, flight time, target, collision mask, bounciness
function setupNewGear(c: AttackCtx, newGear: TGear | null, altUse: boolean): void {
  const a = c.hh.CurAmmoType
  if (followAmmo.has(a)) vars.FollowGear = newGear
  else if (curAmmoGearAmmo.has(a)) vars.CurAmmoGear = newGear
  if (a === TAmmoType.amCake) vars.FollowGear = newGear
  // Pascal dereferences unchecked here; null only for ammo whose Attack case is not ported yet
  if (newGear !== null) setFlightAndTarget(newGear, a)
  if (newGear !== null && (newGear.CollisionMask & lfCurHogCrate) !== 0)
    newGear.CollisionMask &= ~lfCurHogCrate
  if (altUse) vars.FollowGear = null
  if (newGear !== null && (propz(newGear.AmmoType) & ammoprop_SetBounce) !== 0)
    applyBounciness(newGear, c.CurWeapon)
}

// uGearsHedgehog.pas:262-272
function setFlightAndTarget(g: TGear, a: TAmmoType): void {
  if (
    (a === TAmmoType.amMine || a === TAmmoType.amSMine || a === TAmmoType.amAirMine) &&
    gf(gfInfAttack)
  ) {
    g.FlightTime = vars.GameTicks + Math.min(vars.TurnTimeLeft, 1000)
  } else if (a === TAmmoType.amDrill) {
    g.FlightTime = vars.GameTicks + 250
  }
  if ((propz(a) & ammoprop_NeedTarget) !== 0) {
    g.Target.X = vars.TargetPoint.X
    g.Target.Y = vars.TargetPoint.Y
  }
}

// uGearsHedgehog.pas:285
function applyBounciness(g: TGear, CurWeapon: TAmmo): void {
  const elastic = hwDiv(int2hwFloat(CurWeapon.Bounciness), _1000)
  if (hwLt(elastic, _1)) g.Elasticity = hwMul(g.Elasticity, elastic)
  else if (hwGt(elastic, _1)) g.Elasticity = hwSub(_1, hwDiv(hwSub(_1, g.Elasticity), elastic))
}

// uGearsHedgehog.pas:267
export function Attack(Gear: TGear): void {
  const hh = hhOf(Gear)
  vars.bShowFinger = false
  if (!canAttack(Gear, hh)) {
    Gear.Message &= ~gmAttack
    return
  }
  Gear.State |= gstAttacking
  attackCharge(Gear, hh)
  if ((Gear.Message & gmAttack) !== 0) return
  // shortcut: StopSound(sndThrowPowerUp) has no view event yet, add with looped sounds
  if ((propz(hh.CurAmmoType) & ammoprop_Power) !== 0) PlaySound(TSound.sndThrowRelease)
  const altUse = isAltUse(Gear, hh)
  const c = launchCtx(Gear, hh, altUse)
  const voice = ammoz(hh.CurAmmoType).Ammo.AttackVoice
  if (voice !== TSound.sndNone) PlaySound(voice, vars.CurrentTeam?.voicepack)
  const newGear = attackCases[hh.CurAmmoType]?.(c) ?? null
  applyAltUse(c, newGear, altUse)
  setupNewGear(c, newGear, altUse)
  AmmoUsed(hh.CurAmmoType)
  // shortcut: SpeechText bubble skipped, add with vgtSpeechBubble
  Gear.Power = 0
  finishAttack(Gear, hh)
  vars.TargetPoint.X = NoPointX
}

// uGearsHedgehog.pas:322 hand messages to the ammo gear or end the attack
function finishAttack(Gear: TGear, hh: THedgehog): void {
  const cag = vars.CurAmmoGear
  if (cag !== null && (propz(hh.CurAmmoType) & ammoprop_AltUse) === 0) {
    if (hh.CurAmmoType === TAmmoType.amRope || hh.CurAmmoType === TAmmoType.amResurrector) {
      Gear.Message |= gmAttack
    }
    cag.Message = Gear.Message
  } else {
    AfterAttack()
  }
}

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
import { AddVoice, LoopSound, PlaySound, StopSound } from "../events.ts"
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
import { _0, _0_5, _0_6, _0_8, _0_02, _0_03, _1, _1_5, _1000, cLittle } from "../fixedConsts.ts"
import { SendIPC } from "../ipc.ts"
import { landState } from "../land/land.ts"
import { AmmoUsed } from "../stats.ts"
import { TAmmoType, TGearType, THogEffect, TSound } from "../types.ts"
import { vars } from "../variables.ts"
import { AddSpeechBubble } from "../visual/visualGears.ts"
import type { TGear, THedgehog } from "./gear.ts"
import { AfterAttack } from "./hedgehog.ts"
import { AddGear } from "./list.ts"
import { IsHogFacingLeft } from "./utils.ts"

// uGearsHedgehog.pas: newGear^.SoundChannel := LoopSound(snd)
function withLoop(g: TGear | null, snd: TSound): TGear | null {
  if (g) g.SoundChannel = LoopSound(snd)
  return g
}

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
// uGearsHedgehog.pas:366-368 SMine/knife: xx*Power/cPowerDivisor even on alt use (not newDx)
function powerSpeed(c: AttackCtx): [hwFloat, hwFloat, number] {
  const p = c.Gear.Power
  return [hwDivI(hwMulI(c.xx, p), cPowerDivisor), hwDivI(hwMulI(c.yy, p), cPowerDivisor), 0]
}

// hitscan gear spawned one hog radius along the aim
function gunShot(c: AttackCtx, kind: TGearType): TGear {
  return AddGear(
    hwRound(hwAdd(c.Gear.X, hwMulI(c.xx, cHHRadius))),
    hwRound(hwAdd(c.Gear.Y, hwMulI(c.yy, cHHRadius))),
    kind,
    0,
    hwMul(c.xx, _0_5),
    hwMul(c.yy, _0_5),
    0,
  )
}

const attackCases: Partial<Record<TAmmoType, (c: AttackCtx) => TGear | null>> = {
  [TAmmoType.amBazooka]: (c) => AddGear(c.lx, c.ly, TGearType.gtShell, 0, c.newDx, c.newDy, 0),
  [TAmmoType.amGrenade]: (c) =>
    AddGear(c.lx, c.ly, TGearType.gtGrenade, 0, c.newDx, c.newDy, c.CurWeapon.Timer),
  [TAmmoType.amWatermelon]: (c) =>
    AddGear(c.lx, c.ly, TGearType.gtWatermelon, 0, c.newDx, c.newDy, c.CurWeapon.Timer),
  [TAmmoType.amHellishBomb]: (c) =>
    AddGear(c.lx, c.ly, TGearType.gtHellishBomb, 0, c.newDx, c.newDy, 0),
  [TAmmoType.amGasBomb]: (c) =>
    AddGear(c.lx, c.ly, TGearType.gtGasBomb, 0, c.newDx, c.newDy, c.CurWeapon.Timer),
  [TAmmoType.amSnowball]: (c) => AddGear(c.lx, c.ly, TGearType.gtSnowball, 0, c.newDx, c.newDy, 0),
  // uGearsHedgehog.pas:450 starts at the hog itself, half speed aim vector
  [TAmmoType.amBallgun]: (c) =>
    AddGear(
      hwRound(c.Gear.X),
      hwRound(c.Gear.Y),
      TGearType.gtBallGun,
      0,
      hwMul(c.xx, _0_5),
      hwMul(c.yy, _0_5),
      0,
    ),
  [TAmmoType.amMolotov]: (c) => AddGear(c.lx, c.ly, TGearType.gtMolotov, 0, c.newDx, c.newDy, 0),
  [TAmmoType.amFlamethrower]: (c) =>
    AddGear(
      hwRound(c.Gear.X),
      hwRound(c.Gear.Y),
      TGearType.gtFlamethrower,
      0,
      hwMul(c.xx, _0_5),
      hwMul(c.yy, _0_5),
      0,
    ),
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
  [TAmmoType.amDEagle]: (c) => gunShot(c, TGearType.gtDEagleShot),
  [TAmmoType.amSineGun]: (c) => gunShot(c, TGearType.gtSineGunShot),
  // uGearsHedgehog.pas:378 portal ball, Timer = selected color
  [TAmmoType.amPortalGun]: (c) =>
    AddGear(
      hwRound(hwAdd(c.Gear.X, hwMulI(c.xx, cHHRadius))),
      hwRound(hwAdd(c.Gear.Y, hwMulI(c.yy, cHHRadius))),
      TGearType.gtPortal,
      0,
      hwMul(c.xx, _0_6),
      hwMul(c.yy, _0_6),
      c.CurWeapon.Pos,
    ),
  [TAmmoType.amMinigun]: (c) => {
    PlaySound(TSound.sndMinigun)
    return gunShot(c, TGearType.gtMinigun)
  },
  [TAmmoType.amSniperRifle]: (c) => {
    PlaySound(TSound.sndSniperReload)
    return gunShot(c, TGearType.gtSniperRifleShot)
  },
  [TAmmoType.amFirePunch]: (c) =>
    AddGear(c.lx + hwSign(c.Gear.dX) * 10, c.ly, TGearType.gtFirePunch, 0, c.xx, _0, 0),
  [TAmmoType.amWhip]: (c) => {
    const g = AddGear(
      c.lx + hwSign(c.Gear.dX) * 10,
      c.ly,
      TGearType.gtWhip,
      0,
      SignAs(_1, c.Gear.dX),
      hwNeg(_0_8),
      0,
    )
    PlaySound(TSound.sndWhipCrack)
    return g
  },
  [TAmmoType.amHammer]: (c) => {
    const g = AddGear(
      c.lx + hwSign(c.Gear.dX) * 10,
      c.ly,
      TGearType.gtHammer,
      0,
      SignAs(_1, c.Gear.dX),
      hwNeg(_0_8),
      0,
    )
    PlaySound(TSound.sndWhack)
    return g
  },
  [TAmmoType.amSeduction]: (c) => AddGear(c.lx, c.ly, TGearType.gtSeduction, 0, _0, _0, 0),
  [TAmmoType.amKnife]: (c) => {
    const g = AddGear(c.lx, c.ly, TGearType.gtKnife, 0, ...powerSpeed(c))
    g.State |= gstMoving
    g.Radius = 4 // temporarily shrink so it doesn't instantly embed in the ground
    return g
  },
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
  [TAmmoType.amAirMine]: (c) => AddGear(c.lx, c.ly, TGearType.gtAirMine, 0, c.newDx, c.newDy, 0),
  // uGearsHedgehog.pas:485 the piano drops from above the target point
  [TAmmoType.amPiano]: () => AddGear(vars.TargetPoint.X, -1024, TGearType.gtPiano, 0, _0, _0, 0),
  // uGearsHedgehog.pas:487 starts at the hog, half speed aim vector
  [TAmmoType.amLandGun]: (c) =>
    AddGear(
      hwRound(c.Gear.X),
      hwRound(c.Gear.Y),
      TGearType.gtLandGun,
      0,
      hwMul(c.xx, _0_5),
      hwMul(c.yy, _0_5),
      0,
    ),
  // uGearsHedgehog.pas:357
  [TAmmoType.amBee]: (c) => AddGear(c.lx, c.ly, TGearType.gtBee, 0, c.newDx, c.newDy, 0),
  // uGearsHedgehog.pas:444
  [TAmmoType.amKamikaze]: (c) =>
    AddGear(c.lx, c.ly, TGearType.gtKamikaze, 0, hwMul(c.xx, _0_5), hwMul(c.yy, _0_5), 0),
  // uGearsHedgehog.pas:440
  [TAmmoType.amRCPlane]: (c) =>
    withLoop(
      AddGear(
        c.lx,
        c.ly,
        TGearType.gtRCPlane,
        0,
        hwDivI(hwDivI(hwMulI(c.xx, cMaxPower), cPowerDivisor), 4),
        hwDivI(hwDivI(hwMulI(c.yy, cMaxPower), cPowerDivisor), 4),
        0,
      ),
      TSound.sndRCPlane,
    ),
  // uGearsHedgehog.pas:445
  [TAmmoType.amCake]: (c) =>
    AddGear(c.lx + hwSign(c.Gear.dX) * 3, c.ly, TGearType.gtCake, 0, SignAs(cLittle, c.xx), _0, 0),
  // uGearsHedgehog.pas:492
  [TAmmoType.amTardis]: (c) =>
    AddGear(hwRound(c.Gear.X), hwRound(c.Gear.Y), TGearType.gtTardis, 0, _0, _0, 0),
  // uGearsHedgehog.pas:493
  [TAmmoType.amIceGun]: (c) =>
    AddGear(hwRound(c.Gear.X), hwRound(c.Gear.Y), TGearType.gtIceGun, 0, _0, _0, 0),
  // uGearsHedgehog.pas:451
  [TAmmoType.amJetpack]: (c) => AddGear(c.lx, c.ly, TGearType.gtJetpack, 0, _0, _0, 0),
  // uGearsHedgehog.pas:452
  [TAmmoType.amBirdy]: (c) => {
    PlaySound(TSound.sndWhistle)
    return AddGear(c.lx, c.ly - 32, TGearType.gtBirdy, 0, _0, _0, 0)
  },
  // uGearsHedgehog.pas:366
  [TAmmoType.amSMine]: (c) => AddGear(c.lx, c.ly, TGearType.gtSMine, 0, ...powerSpeed(c)),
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
  [TAmmoType.amNapalm]: (c) => AddGear(c.CurWeapon.Pos, 0, TGearType.gtAirAttack, 2, _0, _0, 0),
  [TAmmoType.amMineStrike]: (c) => AddGear(c.CurWeapon.Pos, 0, TGearType.gtAirAttack, 1, _0, _0, 0),
  [TAmmoType.amDrillStrike]: (c) =>
    AddGear(c.CurWeapon.Pos, 0, TGearType.gtAirAttack, 3, _0, _0, c.CurWeapon.Timer),
  [TAmmoType.amPickHammer]: (c) =>
    AddGear(c.lx, c.ly + cHHRadius, TGearType.gtPickHammer, 0, _0, _0, 0),
  [TAmmoType.amBlowTorch]: (c) =>
    AddGear(c.lx, c.ly, TGearType.gtBlowTorch, 0, SignAs(_0_5, c.Gear.dX), _0, 0),
  [TAmmoType.amDrill]: (c) => AddGear(c.lx, c.ly, TGearType.gtDrill, 0, c.newDx, c.newDy, 0),
  [TAmmoType.amTeleport]: (c) => AddGear(c.CurWeapon.Pos, 0, TGearType.gtTeleport, 0, _0, _0, 0),
  // uGearsHedgehog.pas:456
  [TAmmoType.amLowGravity]: () => {
    PlaySound(TSound.sndLowGravity)
    vars.cGravity = vars.cMaxWindSpeed
    vars.cGravityf = 0.000_25 // NOSONAR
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
  // uGearsHedgehog.pas:466
  [TAmmoType.amInvulnerable]: (c) => {
    PlaySound(TSound.sndInvulnerable)
    c.hh.Effects[THogEffect.heInvulnerable] = 1
    return null
  },
  // uGearsHedgehog.pas:477
  [TAmmoType.amLaserSight]: () => {
    PlaySound(TSound.sndLaserSight)
    vars.cLaserSighting = true
    return null
  },
  // uGearsHedgehog.pas:481
  [TAmmoType.amVampiric]: (c) => {
    PlaySound(TSound.sndOw1, c.hh.Team.voicepack)
    vars.cVampiric = true
    return null
  },
  // uGearsHedgehog.pas:488
  [TAmmoType.amResurrector]: (c) =>
    withLoop(AddGear(c.lx, c.ly, TGearType.gtResurrector, 0, _0, _0, 0), TSound.sndResurrector),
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
  if ((propz(hh.CurAmmoType) & ammoprop_Power) !== 0) {
    StopSound(TSound.sndThrowPowerUp)
    PlaySound(TSound.sndThrowRelease)
  }
  const altUse = isAltUse(Gear, hh)
  const c = launchCtx(Gear, hh, altUse)
  const voice = ammoz(hh.CurAmmoType).Ammo.AttackVoice
  if (voice !== TSound.sndNone) AddVoice(voice, vars.CurrentTeam?.voicepack)
  const newGear = attackCases[hh.CurAmmoType]?.(c) ?? null
  applyAltUse(c, newGear, altUse)
  setupNewGear(c, newGear, altUse)
  AmmoUsed(hh.CurAmmoType)
  if (vars.SpeechText !== "") {
    // shortcut: AddChatString (sidChatHog) skipped, no chat log yet
    AddSpeechBubble(hh, vars.SpeechText, vars.SpeechType)
    vars.SpeechText = ""
  }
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
    if (!vars.CurrentTeam?.ExtDriven && (propz(hh.CurAmmoType) & ammoprop_Power) !== 0) SendIPC("a")
    AfterAttack()
  }
}

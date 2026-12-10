// Port of uGearsList.pas: AddGear (per-kind defaults), DeleteGear, gear list linking.

import { FreeActionsList } from "../ai/ai.ts"
import { OnUsedAmmo } from "../ammos.ts"
import { CheckCoordInWater, DeleteCI, RemoveFromProximityCache } from "../collisions.ts"
import {
  ammoprop_NeedTarget,
  ammoprop_NoRoundEnd,
  cakeDmg,
  cBarrelHealth,
  cBlowTorchC,
  cCurrHHZ,
  cHHRadius,
  cHHZ,
  cMaxAngle,
  cMaxHHIndex,
  cResurrectorDist,
  cSeductionDist,
  gfAISurvival,
  gfArtillery,
  gstInBounceEdge,
  gstInvisible,
  gstMoving,
  gstNoGravity,
  gstSubmersible,
  gsttmpFlag,
  lfAll,
  lfNotCurHogCrate,
} from "../consts.ts"
import { visualRandom } from "../events.ts"
import {
  hw,
  hwDivI,
  type hwFloat,
  hwGt,
  hwMul,
  hwMulI,
  hwRound,
  hwSub,
  int2hwFloat,
} from "../fixed.ts"
import {
  _0,
  _0_2,
  _0_3,
  _0_4,
  _0_5,
  _0_6,
  _0_7,
  _0_8,
  _0_9,
  _0_01,
  _0_03,
  _0_08,
  _0_35,
  _0_55,
  _0_93,
  _0_96,
  _0_995,
  _0_999,
  _1,
  _1_5,
  _1_6,
  _2,
  _3,
  _4,
  _5,
  _6,
  _19,
  _50,
  _450,
} from "../fixedConsts.ts"
import { landState } from "../land/land.ts"
import { AddRandomness, GetRandom, GetRandomf } from "../random.ts"
import { HedgehogDamaged } from "../stats.ts"
import { RecountTeamHealth } from "../teams.ts"
import { TAmmoType, TGameType, TGearType, THogEffect, TSound, TWorldEdge } from "../types.ts"
import { vars } from "../variables.ts"
import { type TClan, TGear, type TGearStepProcedure, type THedgehog, type TTeam } from "./gear.ts"
import { newCakeData } from "./handlers/cake.ts"
import { RopePoints } from "./handlers/rope.ts"
import { spawnHealthTagForHH } from "./utils.ts"

// uGearsList.pas:40 GearKindAmmoTypeMap (positional over TGearType)
const GearKindAmmoTypeMap: readonly TAmmoType[] = [
  TAmmoType.amNothing,
  TAmmoType.amNothing,
  TAmmoType.amMine,
  TAmmoType.amNothing,
  TAmmoType.amAirMine,
  TAmmoType.amNothing,
  TAmmoType.amGrenade,
  TAmmoType.amBazooka,
  TAmmoType.amNothing,
  TAmmoType.amBee,
  TAmmoType.amShotgun,
  TAmmoType.amPickHammer,
  TAmmoType.amRope,
  TAmmoType.amDEagle,
  TAmmoType.amDynamite,
  TAmmoType.amClusterBomb,
  TAmmoType.amClusterBomb,
  TAmmoType.amBaseballBat,
  TAmmoType.amFirePunch,
  TAmmoType.amNothing,
  TAmmoType.amNothing,
  TAmmoType.amParachute,
  TAmmoType.amAirAttack,
  TAmmoType.amAirAttack,
  TAmmoType.amBlowTorch,
  TAmmoType.amGirder,
  TAmmoType.amTeleport,
  TAmmoType.amSwitch,
  TAmmoType.amNothing,
  TAmmoType.amMortar,
  TAmmoType.amWhip,
  TAmmoType.amKamikaze,
  TAmmoType.amCake,
  TAmmoType.amSeduction,
  TAmmoType.amWatermelon,
  TAmmoType.amWatermelon,
  TAmmoType.amHellishBomb,
  TAmmoType.amNothing,
  TAmmoType.amDrill,
  TAmmoType.amBallgun,
  TAmmoType.amBallgun,
  TAmmoType.amRCPlane,
  TAmmoType.amSniperRifle,
  TAmmoType.amJetpack,
  TAmmoType.amMolotov,
  TAmmoType.amBirdy,
  TAmmoType.amBirdy,
  TAmmoType.amPortalGun,
  TAmmoType.amPiano,
  TAmmoType.amGasBomb,
  TAmmoType.amSineGun,
  TAmmoType.amFlamethrower,
  TAmmoType.amSMine,
  TAmmoType.amNothing,
  TAmmoType.amHammer,
  TAmmoType.amHammer,
  TAmmoType.amResurrector,
  TAmmoType.amNothing,
  TAmmoType.amSnowball,
  TAmmoType.amNothing,
  TAmmoType.amLandGun,
  TAmmoType.amTardis,
  TAmmoType.amIceGun,
  TAmmoType.amNothing,
  TAmmoType.amNothing,
  TAmmoType.amKnife,
  TAmmoType.amCreeper,
  TAmmoType.amMinigun,
  TAmmoType.amMinigun,
]

// uGearsHandlers.pas doStepHandlers, filled by the handler modules (avoids import cycles)
export const doStepHandlers: (TGearStepProcedure | undefined)[] = []

let GCounter = 0 // uGearsList.pas:113 not re-initialized in Pascal either

const cUsualZ = 500
const cOnHHZ = 2000

// shortcut: Pascal System.random for render-only values (flake frames, ball color), unsynced

// low 32 bits of hwFloat.QWordValue div d
const qwordDiv = (f: hwFloat, mul: number, d: number): number =>
  Number(
    (((BigInt(f.Round) * 2n ** 32n + BigInt(f.Frac)) * BigInt(mul)) / BigInt(d)) & 0xff_ff_ff_ffn,
  )

// uGearsList.pas:119
export function InsertGearToList(Gear: TGear): void {
  let tmp = vars.GearsList
  let ptmp = vars.GearsList
  while (tmp !== null && tmp.Z < Gear.Z) {
    ptmp = tmp
    tmp = tmp.NextGear
  }
  if (ptmp !== tmp && ptmp !== null) {
    Gear.NextGear = ptmp.NextGear
    Gear.PrevGear = ptmp
    if (ptmp.NextGear !== null) ptmp.NextGear.PrevGear = Gear
    ptmp.NextGear = Gear
  } else {
    Gear.NextGear = vars.GearsList
    if (Gear.NextGear !== null) Gear.NextGear.PrevGear = Gear
    vars.GearsList = Gear
  }
}

// uGearsList.pas:148
export function RemoveGearFromList(Gear: TGear): void {
  if (Gear !== vars.GearsList && Gear.NextGear === null && Gear.PrevGear === null) return
  if (Gear.NextGear !== null) Gear.NextGear.PrevGear = Gear.PrevGear
  if (Gear.PrevGear === null) {
    vars.GearsList = Gear.NextGear
  } else {
    Gear.PrevGear.NextGear = Gear.NextGear
  }
  Gear.NextGear = null
  Gear.PrevGear = null
}

// uGearsList.pas:221 gears that can collide with the bounce world edge
const bounceEdgeKinds = new Set<TGearType>([
  TGearType.gtHedgehog,
  TGearType.gtFlame,
  TGearType.gtMine,
  TGearType.gtAirBomb,
  TGearType.gtDrill,
  TGearType.gtNapalmBomb,
  TGearType.gtCase,
  TGearType.gtAirMine,
  TGearType.gtExplosives,
  TGearType.gtGrenade,
  TGearType.gtShell,
  TGearType.gtBee,
  TGearType.gtDynamite,
  TGearType.gtClusterBomb,
  TGearType.gtMelonPiece,
  TGearType.gtCluster,
  TGearType.gtMortar,
  TGearType.gtKamikaze,
  TGearType.gtCake,
  TGearType.gtWatermelon,
  TGearType.gtGasBomb,
  TGearType.gtHellishBomb,
  TGearType.gtBall,
  TGearType.gtRCPlane,
  TGearType.gtSniperRifleShot,
  TGearType.gtShotgunShot,
  TGearType.gtDEagleShot,
  TGearType.gtSineGunShot,
  TGearType.gtMinigunBullet,
  TGearType.gtEgg,
  TGearType.gtPiano,
  TGearType.gtSMine,
  TGearType.gtSnowball,
  TGearType.gtKnife,
  TGearType.gtCreeper,
  TGearType.gtMolotov,
  TGearType.gtFlake,
  TGearType.gtGrave,
  TGearType.gtPortal,
  TGearType.gtTarget,
])

// uGearsList.pas:265 Boom per kind
const BoomOf: Partial<Record<TGearType, number>> = {
  [TGearType.gtFlame]: 2,
  [TGearType.gtHedgehog]: 30,
  [TGearType.gtMine]: 50,
  [TGearType.gtCase]: 25,
  [TGearType.gtAirMine]: 30,
  [TGearType.gtExplosives]: 75,
  [TGearType.gtGrenade]: 50,
  [TGearType.gtShell]: 50,
  [TGearType.gtBee]: 50,
  [TGearType.gtShotgunShot]: 25,
  [TGearType.gtPickHammer]: 6,
  [TGearType.gtDEagleShot]: 7,
  [TGearType.gtDynamite]: 75,
  [TGearType.gtClusterBomb]: 20,
  [TGearType.gtShover]: 30,
  [TGearType.gtFirePunch]: 30,
  [TGearType.gtAirBomb]: 30,
  [TGearType.gtBlowTorch]: 2,
  [TGearType.gtMortar]: 20,
  [TGearType.gtWhip]: 30,
  [TGearType.gtKamikaze]: 30,
  [TGearType.gtCake]: cakeDmg,
  [TGearType.gtWatermelon]: 75,
  [TGearType.gtHellishBomb]: 90,
  [TGearType.gtBall]: 40,
  [TGearType.gtRCPlane]: 25,
  [TGearType.gtSniperRifleShot]: 100_000,
  [TGearType.gtEgg]: 10,
  [TGearType.gtPiano]: 80,
  [TGearType.gtGasBomb]: 20,
  [TGearType.gtSineGunShot]: 35,
  [TGearType.gtSMine]: 30,
  [TGearType.gtSnowball]: 200_000,
  [TGearType.gtPoisonCloud]: 20,
  [TGearType.gtKnife]: 40_000,
  [TGearType.gtCreeper]: 100,
  [TGearType.gtMinigunBullet]: 2,
}

function setBoom(g: TGear, Timer: number): void {
  switch (g.Kind) {
    case TGearType.gtMelonPiece:
    case TGearType.gtCluster:
      g.Boom = Timer
      break
    case TGearType.gtDrill:
      g.Boom = (g.State & gsttmpFlag) === 0 ? 50 : 30
      break
    case TGearType.gtHammer:
      g.Boom = hwGt(vars.cDamageModifier, _1) ? 2 : 3
      break
    default:
      g.Boom = BoomOf[g.Kind] ?? 0
  }
}

interface Phys {
  Radius?: number
  Elasticity?: hwFloat
  Friction?: hwFloat
  Density?: hwFloat
  adv?: boolean
  snd?: TSound
  n?: number
  timer?: number
  rt?: boolean
}
// common physics fields of the AddGear case blocks
function SetPhys(g: TGear, p: Phys): void {
  if (p.snd !== undefined) {
    g.ImpactSound = p.snd
    g.nImpactSounds = p.n ?? 1
  }
  if (p.adv) g.AdvBounce = 1
  if (p.Radius !== undefined) g.Radius = p.Radius
  if (p.Elasticity) g.Elasticity = p.Elasticity
  if (p.Friction) g.Friction = p.Friction
  if (p.Density) g.Density = p.Density
  if (p.rt !== undefined) g.RenderTimer = p.rt
  if (p.timer !== undefined && g.Timer === 0) g.Timer = p.timer
}

function initMine(g: TGear, randomSteps: number, timerDiv: number): void {
  if (g.Timer !== 0) return
  if (vars.cMinesTime < 0) {
    g.Timer = GetRandom(randomSteps) * 100
    g.Karma = 1
  } else g.Timer = Math.trunc(vars.cMinesTime / timerDiv)
}

function initFlake(g: TGear): void {
  g.Pos = 0
  g.Radius = 1
  g.DirAngle = visualRandom(360)
  g.Sticky = true
  if ((g.State & gsttmpFlag) === 0) {
    const neg = GetRandom(2) === 0
    const dxq = 0x40_da * GetRandom(10_000) * 8
    const dyq = 0x3a_d3 * GetRandom(7000) * 8
    g.dX = hw(neg, Math.floor(dxq / 2 ** 32), dxq >>> 0)
    g.dY = hw(false, Math.floor(dyq / 2 ** 32), dyq >>> 0)
    if (GetRandom(2) === 0) g.dX = hw(!g.dX.isNegative, g.dX.Round, g.dX.Frac)
    g.Tint = 0xff_ff_ff_ff
  } else {
    g.Tint = 0x80_80_80_ff // ExplosionBorderColor channels R,G,B = $80 shifted to RGBA
  }
  g.State |= gstInvisible
  g.Health = vars.vobFrameTicks > 0 ? visualRandom(vars.vobFrameTicks) : 0
  if (g.Timer === 0) g.Timer = visualRandom(vars.vobFramesCount)
  g.Damage = (visualRandom(2) * 2 - 1) * (vars.vobVelocity + visualRandom(vars.vobVelocity)) * 8
}

const clanTint = (g: TGear): number => (((g.Hedgehog?.Team.Clan?.Color ?? 0) << 8) | 0xff) >>> 0

// uGearsList.pas:314 per-kind initialization
const kindInit: Partial<Record<TGearType, (g: TGear, Y: number) => void>> = {
  [TGearType.gtGrenade]: (g) =>
    SetPhys(g, {
      snd: TSound.sndGrenadeImpact,
      adv: true,
      Radius: 5,
      Elasticity: _0_8,
      Friction: _0_8,
      Density: _1_5,
      rt: true,
      timer: 3000,
    }),
  [TGearType.gtClusterBomb]: (g) =>
    SetPhys(g, {
      snd: TSound.sndGrenadeImpact,
      adv: true,
      Radius: 5,
      Elasticity: _0_8,
      Friction: _0_8,
      Density: _1_5,
      rt: true,
      timer: 3000,
    }),
  [TGearType.gtGasBomb]: (g) =>
    SetPhys(g, {
      snd: TSound.sndGrenadeImpact,
      adv: true,
      Radius: 5,
      Elasticity: _0_8,
      Friction: _0_8,
      Density: _1_5,
      rt: true,
      timer: 3000,
    }),
  [TGearType.gtWatermelon]: (g) =>
    SetPhys(g, {
      snd: TSound.sndMelonImpact,
      adv: true,
      Radius: 6,
      Elasticity: _0_8,
      Friction: _0_995,
      Density: _2,
      rt: true,
      timer: 3000,
    }),
  [TGearType.gtMelonPiece]: (g) =>
    SetPhys(g, { adv: true, Density: _2, Elasticity: _0_8, Friction: _0_995, Radius: 4 }),
  [TGearType.gtHedgehog]: (g) => {
    SetPhys(g, { adv: true, Radius: cHHRadius, Elasticity: _0_35, Friction: _0_999, Density: _3 })
    g.Angle = cMaxAngle / 2
    g.Z = cHHZ
    const hh = g.Hedgehog
    if (hh === null) return
    if ((landState.GameFlags & gfAISurvival) !== 0 && hh.BotLevel > 0)
      hh.Effects[THogEffect.heResurrectable] = 1
    if ((landState.GameFlags & gfArtillery) !== 0) hh.Effects[THogEffect.heArtillery] = 1
  },
  [TGearType.gtParachute]: (g) => {
    g.Tag = 1
    g.Z = cCurrHHZ
  },
  [TGearType.gtShell]: (g) =>
    SetPhys(g, { Elasticity: _0_8, Friction: _0_8, Radius: 4, Density: _1, adv: true }),
  [TGearType.gtSnowball]: (g) =>
    SetPhys(g, {
      snd: TSound.sndMudballImpact,
      Radius: 4,
      Density: _0_5,
      adv: true,
      Elasticity: _0_8,
      Friction: _0_8,
    }),
  [TGearType.gtFlake]: initFlake,
  [TGearType.gtGrave]: (g) => {
    SetPhys(g, { snd: TSound.sndGraveImpact, Radius: 10, Elasticity: _0_6 })
    g.Z = 1
  },
  [TGearType.gtBee]: (g) => {
    SetPhys(g, { Radius: 5, timer: 500, rt: true, Elasticity: _0_9 })
    g.Tag = 0
    g.State |= gstSubmersible
  },
  [TGearType.gtSeduction]: (g) => SetPhys(g, { Radius: cSeductionDist }),
  [TGearType.gtShotgunShot]: (g) => SetPhys(g, { timer: 900, Radius: 2 }),
  [TGearType.gtPickHammer]: (g) => SetPhys(g, { Radius: 10, timer: 4000 }),
  [TGearType.gtHammerHit]: (g) => SetPhys(g, { Radius: 8, timer: 125 }),
  [TGearType.gtRope]: (g) => {
    g.Radius = 3
    g.Friction = hwMulI(hwMul(_450, _0_01), vars.cRopePercent)
    RopePoints.Count = 0
    g.Tint = 0xd8_d8_d8_ff
    g.Tag = 0
    g.CollisionMask = lfNotCurHogCrate
  },
  [TGearType.gtMine]: (g) => {
    SetPhys(g, {
      snd: TSound.sndMineImpact,
      Radius: 2,
      Elasticity: _0_55,
      Friction: _0_995,
      Density: _1,
    })
    g.Health = 10
    g.State |= gstMoving
    initMine(g, 51, 1)
    g.RenderTimer = true
  },
  [TGearType.gtAirMine]: (g) => {
    SetPhys(g, {
      adv: true,
      snd: TSound.sndAirMineImpact,
      Radius: 8,
      Elasticity: _0_55,
      Friction: _0_995,
      Density: _1,
    })
    g.Health = 30
    g.State |= gstMoving | gstNoGravity | gstSubmersible
    g.Angle = 175
    g.Power = qwordDiv(vars.cMaxWindSpeed, 1, 2)
    g.Pos = qwordDiv(vars.cMaxWindSpeed, 3, 2)
    g.Tag = 0
    initMine(g, 13, 4)
    g.RenderTimer = true
    g.WDTimer = g.Timer
  },
  [TGearType.gtSMine]: (g) => {
    g.Health = 10
    g.State |= gstMoving
    SetPhys(g, {
      Radius: 2,
      Elasticity: _0_55,
      Friction: _0_995,
      Density: _1_6,
      adv: true,
      timer: 500,
      rt: true,
    })
    g.Sticky = true
  },
  [TGearType.gtKnife]: (g) => {
    g.ImpactSound = TSound.sndKnifeImpact
    SetPhys(g, { adv: true, Elasticity: _0_8, Friction: _0_8, Density: _4, Radius: 7 })
    g.Sticky = true
  },
  [TGearType.gtCase]: (g) =>
    SetPhys(g, { snd: TSound.sndCaseImpact, Radius: 16, Elasticity: _0_3, timer: 500 }),
  [TGearType.gtExplosives]: (g) => {
    g.AdvBounce = 1
    if (vars.GameType === TGameType.gmtDemo || vars.GameType === TGameType.gmtRecord)
      g.RenderHealth = true
    SetPhys(g, {
      snd: TSound.sndGrenadeImpact,
      Radius: 16,
      Elasticity: _0_4,
      Friction: _0_995,
      Density: _6,
    })
    g.Health = cBarrelHealth
    g.Z = cHHZ - 1
  },
  [TGearType.gtDEagleShot]: (g) => {
    g.Radius = 1
    g.Health = 50
  },
  [TGearType.gtSniperRifleShot]: (g) => {
    g.Radius = 1
    g.Health = 50
  },
  [TGearType.gtDynamite]: (g) =>
    SetPhys(g, { Radius: 3, Elasticity: _0_55, Friction: _0_03, Density: _2, timer: 5000 }),
  [TGearType.gtCluster]: (g) =>
    SetPhys(g, { adv: true, Elasticity: _0_8, Friction: _0_8, Radius: 2, Density: _1_5, rt: true }),
  [TGearType.gtShover]: (g) => {
    g.Radius = 20
    g.Tag = 0
    g.Timer = 50
  },
  [TGearType.gtFlame]: (g) => {
    g.Tag = GetRandom(32)
    g.Radius = 1
    g.Health = 5
    g.Density = _1
    g.FlightTime = 9_999_999
    if (g.dY.Round === 0 && g.dY.Frac === 0 && g.dX.Round === 0 && g.dX.Frac === 0) {
      g.dY = hwMul(hwSub(GetRandomf(), _0_8), _0_03)
      g.dX = hwMul(hwSub(GetRandomf(), _0_5), _0_4)
    }
  },
  [TGearType.gtFirePunch]: (g, Y) => {
    SetPhys(g, { timer: 3000, Radius: 15 })
    g.Tag = Y
  },
  [TGearType.gtAirAttack]: (g) => {
    g.Health = 6
    g.Damage = 30
    g.Z = cHHZ + 2
    g.Karma = 0
    g.Radius = 150
    g.FlightTime = 0
    g.Power = 0
    g.WDTimer = 0
    g.Density = _19
    g.Tint = clanTint(g)
  },
  [TGearType.gtAirBomb]: (g) =>
    SetPhys(g, { adv: true, Radius: 5, Density: _2, Elasticity: _0_55, Friction: _0_995 }),
  [TGearType.gtBlowTorch]: (g) => SetPhys(g, { Radius: cHHRadius + cBlowTorchC, timer: 7500 }),
  [TGearType.gtSwitcher]: (g) => {
    g.Z = cCurrHHZ
  },
  [TGearType.gtTarget]: (g) =>
    SetPhys(g, { snd: TSound.sndGrenadeImpact, Radius: 10, Elasticity: _0_3 }),
  [TGearType.gtTardis]: (g) => {
    g.Pos = 1
    g.Tag = 0
    g.Z = cCurrHHZ + 1
  },
  [TGearType.gtMortar]: (g) =>
    SetPhys(g, { adv: true, Radius: 4, Elasticity: _0_2, Friction: _0_08, Density: _1 }),
  [TGearType.gtWhip]: (g) => SetPhys(g, { Radius: 20 }),
  [TGearType.gtHammer]: (g) => SetPhys(g, { Radius: 20 }),
  [TGearType.gtKamikaze]: (g) => {
    g.Health = 2048
    g.Radius = 20
  },
  [TGearType.gtCake]: (g) => {
    g.Health = 2048
    g.Radius = 7
    g.Z = cOnHHZ
    g.RenderTimer = false
    g.DirAngle = -90 * (g.dX.isNegative ? -1 : 1)
    g.FlightTime = 100
    g.Angle = g.dX.isNegative ? 3 : 1
    g.Data = newCakeData()
  },
  [TGearType.gtHellishBomb]: (g) =>
    SetPhys(g, {
      snd: TSound.sndHellishImpact1,
      n: 4,
      adv: true,
      Radius: 4,
      Elasticity: _0_5,
      Friction: _0_96,
      Density: _1_5,
      rt: true,
      timer: 5000,
    }),
  [TGearType.gtDrill]: (g) => {
    SetPhys(g, { adv: true, Elasticity: _0_8, Friction: _0_8, timer: 5000 })
    g.Tag = 0
    g.Pos = 0
    g.Radius = 4
    g.Density = _1
  },
  [TGearType.gtBall]: (g) => {
    SetPhys(g, { snd: TSound.sndGrenadeImpact, adv: true, Radius: 5 })
    g.Tag = visualRandom(8)
    SetPhys(g, { timer: 5000, Elasticity: _0_7, Friction: _0_995, Density: _1_5 })
  },
  [TGearType.gtBallGun]: (g) => SetPhys(g, { timer: 5001 }),
  [TGearType.gtRCPlane]: (g) => {
    SetPhys(g, { timer: 15_000 })
    g.Health = 3
    g.Radius = 8
    g.Tint = clanTint(g)
  },
  [TGearType.gtJetpack]: (g) => {
    g.Health = 2000
    g.Damage = 100
    g.State |= gstSubmersible
  },
  [TGearType.gtMolotov]: (g) =>
    SetPhys(g, { adv: true, Radius: 6, Elasticity: _0_8, Friction: _0_8, Density: _2 }),
  [TGearType.gtBirdy]: (g) => {
    g.Radius = 16
    g.Health = 2000
    g.FlightTime = 2
    g.Z = cCurrHHZ
  },
  [TGearType.gtEgg]: (g) =>
    SetPhys(g, {
      adv: true,
      Radius: 4,
      Elasticity: _0_6,
      Friction: _0_96,
      Density: _1,
      timer: 3000,
    }),
  [TGearType.gtPortal]: (g) => {
    SetPhys(g, { snd: TSound.sndMelonImpact, Radius: 17 })
    g.Tag = 2 * g.Timer
    g.Timer = 15_000
    g.RenderTimer = false
    g.Health = 100
    g.Sticky = true
  },
  [TGearType.gtPiano]: (g) => SetPhys(g, { Radius: 32, Density: _50 }),
  [TGearType.gtSineGunShot]: (g) => {
    g.Radius = 5
    g.Health = 6000
  },
  [TGearType.gtFlamethrower]: (g) => {
    g.Tag = 10
    SetPhys(g, { timer: 10 })
    g.Health = 500
    g.Damage = 100
  },
  [TGearType.gtLandGun]: (g) => {
    g.Tag = 10
    SetPhys(g, { timer: 10 })
    g.Health = 1000
    g.Damage = 100
  },
  [TGearType.gtPoisonCloud]: (g) => {
    SetPhys(g, { timer: 5000 })
    g.dY = hwDivI(int2hwFloat(-4 + GetRandom(8)), 1000)
    g.Tint = 0xc0_c0_00_c0
  },
  [TGearType.gtResurrector]: (g) => {
    g.Radius = cResurrectorDist
    g.Tag = 0
    g.Tint = 0xf5_db_35_ff
  },
  [TGearType.gtWaterUp]: (g) => {
    g.Tag = 47
  },
  [TGearType.gtNapalmBomb]: (g) =>
    SetPhys(g, { Elasticity: _0_8, Friction: _0_8, timer: 1000, Radius: 5, Density: _1_5 }),
  [TGearType.gtIceGun]: (g) => {
    g.Health = 1000
    g.Radius = 8
    g.Density = _0
    g.Tag = 0
  },
  [TGearType.gtCreeper]: (g) => {
    SetPhys(g, { Radius: cHHRadius, Elasticity: _0_35, Friction: _0_93, Density: _5 })
    SetPhys(g, { adv: true, snd: TSound.sndAirMineImpact })
    g.Health = 30
    g.Radius = 8
    g.Angle = 175
    g.Power = qwordDiv(vars.cMaxWindSpeed, 1, 2)
    g.Pos = qwordDiv(vars.cMaxWindSpeed, 3, 2)
    SetPhys(g, { timer: 5000 })
    g.WDTimer = g.Timer
  },
  [TGearType.gtMinigun]: (g) => {
    SetPhys(g, { timer: 601 })
    g.Karma = 3451
  },
  [TGearType.gtMinigunBullet]: (g) => {
    g.Radius = 1
    g.Health = 2
  },
  [TGearType.gtGenericFaller]: (g) =>
    SetPhys(g, { adv: true, Radius: 1, Elasticity: _0_9, Friction: _0_995, Density: _1 }),
}

// uGearsList.pas:171
export function AddGear /* NOSONAR */(
  X: number,
  Y: number,
  Kind: TGearType,
  State: number,
  dX: hwFloat,
  dY: hwFloat,
  Timer: number,
  newUid = 0,
): TGear {
  if (newUid === 0) GCounter++
  const gear = new TGear()
  gear.X = int2hwFloat(X)
  gear.Y = int2hwFloat(Y)
  gear.Kind = Kind
  gear.State = State >>> 0
  gear.Active = true
  gear.dX = dX
  gear.dY = dY
  gear.doStep = doStepHandlers[Kind] ?? null // NOSONAR
  gear.CollisionIndex = -1
  gear.Timer = Timer
  gear.uid = newUid === 0 ? GCounter : newUid
  gear.SoundChannel = -1
  gear.ImpactSound = TSound.sndNone
  gear.Density = _1
  gear.AmmoType = GearKindAmmoTypeMap[Kind] ?? TAmmoType.amNothing
  gear.CollisionMask = lfAll
  gear.Tint = 0xff_ff_ff_ff
  gear.Sticky = false

  const cur = vars.CurrentHedgehog
  if (cur !== null) {
    gear.Hedgehog = cur
    if (cur.Gear !== null && hwRound(cur.Gear.X) === X && hwRound(cur.Gear.Y) === Y)
      gear.CollisionMask = lfNotCurHogCrate
  }

  const propz = vars.Ammoz[gear.AmmoType]?.Ammo.Propz ?? 0
  gear.Z = (propz & ammoprop_NeedTarget) === 0 ? cUsualZ : cHHZ + 1

  // Radius is still 0 here, as in Pascal
  if (landState.WorldEdge === TWorldEdge.weBounce) {
    const x = hwRound(gear.X)
    if (
      (x - gear.Radius < landState.leftX || x + gear.Radius > landState.rightX) &&
      bounceEdgeKinds.has(Kind)
    ) {
      gear.State |= gstInBounceEdge
    }
  }

  setBoom(gear, Timer)
  kindInit[Kind]?.(gear, Y)

  InsertGearToList(gear)
  return gear
}

// uGearsList.pas:829 the current hog is deleted
function deleteCurHogGear(cur: THedgehog): void {
  vars.AttackBar = 0
  FreeActionsList() // to avoid ThinkThread on drowned gear
  if (
    ((vars.Ammoz[cur.CurAmmoType]?.Ammo.Propz ?? 0) & ammoprop_NoRoundEnd) !== 0 &&
    cur.MultiShootAttacks > 0
  ) {
    OnUsedAmmo(cur)
  }
}

// uGearsList.pas:829 king died: all other hogs of the team die too
function killTeamOnKingDeath(team: TTeam): void {
  team.hasKing = false
  for (let t = 0; t <= cMaxHHIndex; t++) {
    const other = team.Hedgehogs[t]
    if (other?.Gear) {
      other.Gear.Health = 0
    } else if (other?.GearHidden) {
      other.GearHidden.Health = 0
    }
  }
}

// uGearsList.pas:829 hedgehog part of DeleteGear
function deleteHedgehogGear(Gear: TGear): void {
  const hh = Gear.Hedgehog
  if (hh === null) return
  const team = hh.Team
  const clan = team.Clan
  const cur = vars.CurrentHedgehog
  if (clan && (Gear !== cur?.Gear || vars.CurAmmoGear?.Kind !== TGearType.gtKamikaze)) {
    clan.Flawless = false
  }
  if (CheckCoordInWater(hwRound(Gear.X), hwRound(Gear.Y))) {
    const t = Math.max(Gear.Damage, Gear.Health)
    Gear.Damage = t
    spawnHealthTagForHH(Gear, t)
  }
  if (cur !== null && cur.Gear === Gear) deleteCurHogGear(cur)
  hh.Gear = null
  if (hh.King) killTeamOnKingDeath(team)
  if (clan && !clan.Passive) updateClanPassive(clan)
  if (Gear.LastDamage !== null && cur !== null) HedgehogDamaged(Gear, Gear.LastDamage, 0, true)
  else if (cur !== null) HedgehogDamaged(Gear, cur, 0, true)
  vars.KilledHHs++
  RecountTeamHealth(team)
  if (cur !== null && cur.Effects[THogEffect.heResurrectable] !== 0 && clan !== cur.Team.Clan)
    cur.Team.stats.AIKills++
}

// uGearsList.pas:886 clan is passive unless a non-passive team still has a hog
function updateClanPassive(clan: TClan): void {
  clan.Passive = true
  for (let i = 0; i < clan.TeamsNumber; i++) {
    const team = clan.Teams[i]
    if (!team || team.Passive) continue
    if (team.Hedgehogs.some((h) => h.Gear !== null || h.GearHidden !== null)) {
      clan.Passive = false
      return
    }
  }
}

// uGearsList.pas:844 clear links to the gear and run kind specific cleanup
function deleteGearUnlink(Gear: TGear): void {
  if (
    Gear.Kind === TGearType.gtHedgehog ||
    Gear.Kind === TGearType.gtMine ||
    Gear.Kind === TGearType.gtExplosives
  ) {
    for (let it = vars.GearsList; it !== null; it = it.NextGear) {
      if (it.LinkedGear === Gear) it.LinkedGear = null
    }
  }
  if (Gear.Kind === TGearType.gtPortal) {
    if (Gear.LinkedGear !== null && Gear.LinkedGear.LinkedGear === Gear) {
      Gear.LinkedGear.LinkedGear = null
    }
  } else if (Gear.Kind === TGearType.gtCake) {
    Gear.Data = null
  } else if (Gear.Kind === TGearType.gtHedgehog) {
    deleteHedgehogGear(Gear)
  }
}

// uGearsList.pas:844
export function DeleteGear(Gear: TGear): void {
  DeleteCI(Gear)
  RemoveFromProximityCache(Gear)

  deleteGearUnlink(Gear)

  AddRandomness(
    (Gear.X.Round ^
      Gear.X.Frac ^
      Gear.dX.Round ^
      Gear.dX.Frac ^
      Gear.Y.Round ^
      Gear.Y.Frac ^
      Gear.dY.Round ^
      Gear.dY.Frac) >>>
      0,
  )
  if (vars.CurAmmoGear === Gear) vars.CurAmmoGear = null
  if (vars.FollowGear === Gear) vars.FollowGear = null
  if (vars.lastGearByUID === Gear) vars.lastGearByUID = null
  if (Gear.Hedgehog?.GearHidden === Gear) {
    Gear.Hedgehog.GearHidden = null
  } else {
    RemoveGearFromList(Gear)
  }
}

// test helper: Pascal never resets GCounter, tests need fresh uids per scenario
export function resetGCounter(): void {
  GCounter = 0
}

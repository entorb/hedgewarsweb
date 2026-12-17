// Port of uGears.pas: ProcessGears (gear loop + end-of-turn state machine), AddMiscGears,
// AssignHHCoords, health machine, sudden death, handler table.
import { FreeActionsList } from "../ai/ai.ts"
import { OnUsedAmmo, ResetWeapons } from "../ammos.ts"
import { AddCI, TestCollisionXwithGear, TestCollisionYwithGear } from "../collisions.ts"
import { ParseCommand } from "../commands.ts"
import {
  ammoprop_DoesntStopTimerInMultiShoot,
  ammoprop_DoesntStopTimerWhileAttacking,
  ammoprop_DoesntStopTimerWhileAttackingInInfAttackMode,
  ammoprop_NeedTarget,
  cBorderWidth,
  gfDivideTeams,
  gfInfAttack,
  gfInvulnerable,
  gfKing,
  gfLaserSight,
  gfLowGravity,
  gfOneClanMode,
  gfPlaceHog,
  gfResetHealth,
  gfResetWeps,
  gfVampiric,
  gmAddToList,
  gmDelete,
  gmRemoveFromList,
  gstAttacked,
  gstAttacking,
  gstChooseTarget,
  gstHHDriven,
  gstInvisible,
  gsttmpFlag,
  lfBasic,
  posCaseHealth,
  sfMax,
} from "../consts.ts"
import { AddVoice, emit, msg, PlaySound } from "../events.ts"
import {
  hw,
  hwAbs,
  hwAdd,
  hwLt,
  hwMul,
  hwMulI,
  hwRound,
  hwSqr,
  hwSub,
  int2hwFloat,
} from "../fixed.ts"
import { _0, _0_000004, _1, _90, _360 } from "../fixedConsts.ts"
import { hiTicksStep } from "../ipc.ts"
import { CheckLandValue, DrawExplosion, SweepDirty } from "../land/graphics.ts"
import { landState } from "../land/land.ts"
import { ForcePlaceOnLand, spriteFrameSize } from "../land/placement.ts"
import { AddRandomness, GetRandom, GetRandomf } from "../random.ts"
import { statsState, TurnReaction, TurnStats, TurnStatsReset } from "../stats.ts"
import { AfterSwitchHedgehog, CheckForWin, RecountTeamHealth, SwitchHedgehog } from "../teams.ts"
import {
  TAmmoType,
  TDamageSource,
  TGearType,
  THogEffect,
  TMapGen,
  TScreenFade,
  TSound,
  TSprite,
  TWorldEdge,
} from "../types.ts"
import { vars } from "../variables.ts"
import { ChangeToSDClouds, ChangeToSDFlakes } from "../visual/particles.ts"
import { doStepAddAmmo, SpawnBoxOfSmth } from "./crates.ts"
import type { TClan, TGear, THedgehog, TTeam } from "./gear.ts"
import { doStepAirMine } from "./handlers/airmine.ts"
import { doStepAirAttack, doStepAirBomb } from "./handlers/airstrikes.ts"
import { doStepBee } from "./handlers/bee.ts"
import { doStepBirdy, doStepEggWork } from "./handlers/birdy.ts"
import { doStepBlowTorch } from "./handlers/blowtorch.ts"
import { doStepCake } from "./handlers/cake.ts"
import { doStepPickHammer } from "./handlers/digging.ts"
import { doStepDrill } from "./handlers/drill.ts"
import { doStepGrave } from "./handlers/falling.ts"
import { doStepFlame } from "./handlers/fire.ts"
import {
  doStepDEagleShot,
  doStepMinigun,
  doStepMinigunBullet,
  doStepShotgunShot,
  doStepSineGunShot,
  doStepSniperRifleShot,
} from "./handlers/guns.ts"
import { doStepIceGun } from "./handlers/icegun.ts"
import { doStepJetpack } from "./handlers/jetpack.ts"
import { doStepKamikaze, initKamikaze } from "./handlers/kamikaze.ts"
import {
  doStepFirePunch,
  doStepHammer,
  doStepHammerHit,
  doStepKnife,
  doStepSeduction,
  doStepShover,
  doStepWhip,
} from "./handlers/melee.ts"
import { doStepCase, doStepMine, doStepSMine, doStepTarget } from "./handlers/mines.ts"
import { doStepActionTimer, doStepGenericFaller, doStepWaterUp } from "./handlers/misc.ts"
import { doStepPortalShot } from "./handlers/portal.ts"
import {
  doStepBallgun,
  doStepBomb,
  doStepCluster,
  doStepDynamite,
  doStepFlamethrower,
  doStepMolotov,
  doStepMortar,
  doStepNapalmBomb,
  doStepPoisonCloud,
  doStepShell,
  doStepSnowball,
} from "./handlers/projectiles.ts"
import { doStepRCPlane } from "./handlers/rcplane.ts"
import { doStepRope } from "./handlers/rope.ts"
import { doStepLandGun, doStepPiano, doStepSnowflake } from "./handlers/special.ts"
import { doStepTardis } from "./handlers/tardis.ts"
import {
  doStepGirder,
  doStepParachute,
  doStepResurrector,
  doStepSwitcher,
  doStepTeleport,
} from "./handlers/tools.ts"
import { doStepHedgehog } from "./hedgehog.ts"
import {
  AddGear,
  DeleteGear,
  doStepHandlers,
  InsertGearToList,
  RemoveGearFromList,
} from "./list.ts"
import {
  FindPlace,
  HHHeal,
  HHHurt,
  ModifyDamage,
  SetAllToActive,
  spawnHealthTagForHH,
} from "./utils.ts"

// uGears.pas:62 step
export const TStep = {
  stInit: 0,
  stDelay1: 1,
  stChDmg: 2,
  stSweep: 3,
  stTurnStats: 4,
  stChWin1: 5,
  stTurnReact: 6,
  stDelay2: 7,
  stChWin2: 8,
  stWater: 9,
  stChWin3: 10,
  stChKing: 11,
  stSuddenDeath: 12,
  stDelay3: 13,
  stHealth: 14,
  stSpawn: 15,
  stDelay4: 16,
  stNTurn: 17,
} as const
export type TStep = (typeof TStep)[keyof typeof TStep]

const delayInit = 50
const delaySDStart = 1600
const delaySDWarning = 1000
const delayDamageTagFull = 1500
const delayDamageTagShort = 500
const delayTurnReact = 800
const delayFinal = 100

// uGears.pas:1389 initModule unit globals
const fresh = () => ({
  skipFlag: false,
  delay: 0,
  delay2: 0,
  step: TStep.stDelay1 as TStep,
  NewTurnTick: 0xff_ff_ff_ff,
})
export const processState = fresh()

const gf = (flag: number): boolean => (landState.GameFlags & flag) !== 0
const hhOf = (g: TGear): THedgehog => g.Hedgehog as THedgehog

// uGears.pas:1389 handler table (kinds without a ported handler stay inert until their phase)
export function initGears(): void {
  Object.assign(processState, fresh())
  doStepHandlers.length = 0
  doStepHandlers[TGearType.gtHedgehog] = doStepHedgehog
  doStepHandlers[TGearType.gtMine] = doStepMine
  doStepHandlers[TGearType.gtSMine] = doStepSMine
  doStepHandlers[TGearType.gtAirMine] = doStepAirMine
  doStepHandlers[TGearType.gtPiano] = doStepPiano
  doStepHandlers[TGearType.gtLandGun] = doStepLandGun
  doStepHandlers[TGearType.gtFlake] = doStepSnowflake
  doStepHandlers[TGearType.gtDynamite] = doStepDynamite
  doStepHandlers[TGearType.gtCase] = doStepCase
  doStepHandlers[TGearType.gtExplosives] = doStepCase
  doStepHandlers[TGearType.gtGrave] = doStepGrave
  doStepHandlers[TGearType.gtATStartGame] = doStepActionTimer
  doStepHandlers[TGearType.gtATFinishGame] = doStepActionTimer
  doStepHandlers[TGearType.gtTarget] = doStepTarget
  doStepHandlers[TGearType.gtGenericFaller] = doStepGenericFaller
  doStepHandlers[TGearType.gtWaterUp] = doStepWaterUp
  doStepHandlers[TGearType.gtShell] = doStepShell
  doStepHandlers[TGearType.gtShotgunShot] = doStepShotgunShot
  doStepHandlers[TGearType.gtDEagleShot] = doStepDEagleShot
  doStepHandlers[TGearType.gtSniperRifleShot] = doStepSniperRifleShot
  doStepHandlers[TGearType.gtBee] = doStepBee
  doStepHandlers[TGearType.gtKamikaze] = doStepKamikaze
  doStepHandlers[TGearType.gtRCPlane] = doStepRCPlane
  doStepHandlers[TGearType.gtJetpack] = doStepJetpack
  doStepHandlers[TGearType.gtBirdy] = doStepBirdy
  doStepHandlers[TGearType.gtEgg] = doStepEggWork
  doStepHandlers[TGearType.gtCake] = doStepCake
  doStepHandlers[TGearType.gtTardis] = doStepTardis
  doStepHandlers[TGearType.gtPortal] = doStepPortalShot
  doStepHandlers[TGearType.gtIceGun] = doStepIceGun
  doStepHandlers[TGearType.gtMinigun] = doStepMinigun
  doStepHandlers[TGearType.gtSineGunShot] = doStepSineGunShot
  doStepHandlers[TGearType.gtMinigunBullet] = doStepMinigunBullet
  doStepHandlers[TGearType.gtGrenade] = doStepBomb
  doStepHandlers[TGearType.gtClusterBomb] = doStepBomb
  doStepHandlers[TGearType.gtWatermelon] = doStepBomb
  doStepHandlers[TGearType.gtHellishBomb] = doStepBomb
  doStepHandlers[TGearType.gtGasBomb] = doStepBomb
  doStepHandlers[TGearType.gtBall] = doStepBomb
  doStepHandlers[TGearType.gtBallGun] = doStepBallgun
  doStepHandlers[TGearType.gtMolotov] = doStepMolotov
  doStepHandlers[TGearType.gtFlamethrower] = doStepFlamethrower
  doStepHandlers[TGearType.gtNapalmBomb] = doStepNapalmBomb
  doStepHandlers[TGearType.gtSnowball] = doStepSnowball
  doStepHandlers[TGearType.gtPoisonCloud] = doStepPoisonCloud
  doStepHandlers[TGearType.gtCluster] = doStepCluster
  doStepHandlers[TGearType.gtMelonPiece] = doStepCluster
  doStepHandlers[TGearType.gtMortar] = doStepMortar
  doStepHandlers[TGearType.gtFlame] = doStepFlame
  doStepHandlers[TGearType.gtFirePunch] = doStepFirePunch
  doStepHandlers[TGearType.gtShover] = doStepShover
  doStepHandlers[TGearType.gtWhip] = doStepWhip
  doStepHandlers[TGearType.gtHammer] = doStepHammer
  doStepHandlers[TGearType.gtHammerHit] = doStepHammerHit
  doStepHandlers[TGearType.gtSeduction] = doStepSeduction
  doStepHandlers[TGearType.gtKnife] = doStepKnife
  doStepHandlers[TGearType.gtPickHammer] = doStepPickHammer
  doStepHandlers[TGearType.gtBlowTorch] = doStepBlowTorch
  doStepHandlers[TGearType.gtDrill] = doStepDrill
  doStepHandlers[TGearType.gtParachute] = doStepParachute
  doStepHandlers[TGearType.gtRope] = doStepRope
  doStepHandlers[TGearType.gtGirder] = doStepGirder
  doStepHandlers[TGearType.gtTeleport] = doStepTeleport
  doStepHandlers[TGearType.gtAirAttack] = doStepAirAttack
  doStepHandlers[TGearType.gtAirBomb] = doStepAirBomb
  doStepHandlers[TGearType.gtAddAmmo] = doStepAddAmmo
  doStepHandlers[TGearType.gtSwitcher] = doStepSwitcher
  doStepHandlers[TGearType.gtResurrector] = doStepResurrector
  initKamikaze()
  vars.CurAmmoGear = null
  vars.GearsList = null
  vars.KilledHHs = 0
  vars.SuddenDeath = false
  vars.SuddenDeathDmg = false
  // uWorld.pas:215 fade in from black at start
  vars.ScreenFade = TScreenFade.sfFromBlack
  vars.ScreenFadeValue = sfMax
  vars.ScreenFadeSpeed = 1
  vars.AllInactive = false
  vars.PrvInactive = false
}

// uGears.pas:81 apply pending damage to a hog
function applyHogDamage(g: TGear, hh: THedgehog): void {
  const dmg = g.Damage
  if (g.Health < dmg) {
    g.Active = true
    g.Health = 0
  } else {
    g.Health -= dmg
  }
  spawnHealthTagForHH(g, dmg)
  RecountTeamHealth(hh.Team)
}

// uGears.pas:81 returns true if no hog took damage
function CheckNoDamage(): boolean {
  let result = true
  for (let g = vars.GearsList; g !== null; g = g.NextGear) {
    if (g.Kind !== TGearType.gtHedgehog) continue
    if (gf(gfInfAttack) && !(hwLt(hwAbs(g.dX), _0_000004) && hwLt(hwAbs(g.dY), _0_000004))) continue
    if (!checkNoDamageHog(g)) result = false
  }
  return result
}

// uGears.pas:81 one hog, returns false if it took damage
function checkNoDamageHog(g: TGear): boolean {
  let result = true
  const hh = hhOf(g)
  if (!vars.isInMultiShoot) g.Damage += g.Karma
  if (g.Damage !== 0 && hh.Effects[THogEffect.heInvulnerable] === 0) {
    result = false
    applyHogDamage(g, hh)
  } else if (gf(gfKing) && !hh.Team.hasKing) {
    g.Active = true
    g.Health = 0
    RecountTeamHealth(hh.Team)
  }
  if (!vars.isInMultiShoot) g.Karma = 0
  g.Damage = 0
  return result
}

// SweepDirty + texture update of the swept tiles (Pascal: UpdateLandTexture inside SweepDirty)
function sweepDirty(): boolean {
  const r = SweepDirty()
  for (const rect of r.rects) emit({ type: "landChanged", rect })
  return r.changed
}

// uGears.pas:135
function DoDelay(): boolean {
  if (processState.delay <= 0) processState.delay = 1
  else processState.delay--
  return processState.delay === 0
}

// uGears.pas:144
function CheckMinionsDie(): boolean {
  if (!gf(gfKing)) return false
  for (let g = vars.GearsList; g !== null; g = g.NextGear) {
    if (g.Kind === TGearType.gtHedgehog && !hhOf(g).King && !hhOf(g).Team.hasKing) return true
  }
  return false
}

// uGears.pas:163 poison, sudden death and lonely-king damage between turns
function HealthMachine(): void {
  for (let g = vars.GearsList; g !== null; g = g.NextGear) {
    if (g.Kind !== TGearType.gtHedgehog) continue
    healthMachineHog(g, hhOf(g))
  }
}

// uGears.pas:163 damage sum for one hog
function healthMachineHog(g: TGear, hh: THedgehog): void {
  let tmp = 0
  if (hh.Effects[THogEffect.hePoisoned] !== 0 && hh.Effects[THogEffect.heFrozen] === 0) {
    tmp += ModifyDamage(hh.Effects[THogEffect.hePoisoned], g)
    if (gf(gfResetHealth)) hh.InitialHealth--
  }
  if (statsState.TotalRoundsPre > vars.cSuddenDTurns - 1) {
    tmp += vars.cHealthDecrease
    if (gf(gfResetHealth)) hh.InitialHealth -= vars.cHealthDecrease
  }
  if (hh.King && isLonelyKing(hh)) {
    tmp += 5
    if (gf(gfResetHealth)) hh.InitialHealth -= 5
  }
  if (hh.InitialHealth < 1) hh.InitialHealth = 1
  if (tmp > 0) {
    tmp = Math.min(tmp, Math.max(0, g.Health - 1 - g.Damage))
    g.Damage += tmp
    if (tmp > 0) HHHurt(hh, TDamageSource.dsPoison, tmp)
  }
}

// uGears.pas:163 no other hog of the team is alive
function isLonelyKing(hh: THedgehog): boolean {
  return !hh.Team.Hedgehogs.slice(0, hh.Team.HedgehogsNumber).some(
    (o) => o.Gear !== null && !o.King && o.Gear.Health > o.Gear.Damage,
  )
}

// uGears.pas:1296
function IsClockRunning(): boolean {
  const cur = vars.CurrentHedgehog as THedgehog
  const p = vars.Ammoz[cur.CurAmmoType]?.Ammo.Propz ?? 0
  if (cur.Gear === null) return false
  const attackStopsClock = !(
    (cur.Gear.State & gstAttacking) === 0 ||
    (p & ammoprop_DoesntStopTimerWhileAttacking) !== 0 ||
    (gf(gfInfAttack) && (p & ammoprop_DoesntStopTimerWhileAttackingInInfAttackMode) !== 0) ||
    cur.CurAmmoType === TAmmoType.amSniperRifle
  )
  return !(
    attackStopsClock ||
    (vars.isInMultiShoot && (p & ammoprop_DoesntStopTimerInMultiShoot) !== 0)
  )
}

const notBetween = (): boolean => !(vars.bBetweenTurns || vars.isInMultiShoot)

// uGears.pas:466 stSuddenDeath step
function stepSuddenDeath(): void {
  const p = processState
  const pre = statsState.TotalRoundsPre
  if ((vars.cWaterRise === 0 && vars.cHealthDecrease === 0) || !notBetween()) {
    p.step += 2
    return
  }
  if (pre === vars.cSuddenDTurns && !vars.SuddenDeath) {
    StartSuddenDeath()
    p.delay = delaySDStart
    p.step++
    return
  }
  if (
    pre < vars.cSuddenDTurns &&
    (vars.LastSuddenDWarn === -2 || vars.LastSuddenDWarn !== pre) &&
    suddenDeathWarn(pre)
  ) {
    return
  }
  p.step += 2
}

// uGears.pas:466 warn about upcoming Sudden Death, true if a warning was shown
function suddenDeathWarn(pre: number): boolean {
  const i = vars.cSuddenDTurns - pre
  if (!(i > 0 && (i <= 3 || i === 7 || i % 50 === 0 || (i <= 25 && i % 5 === 0)))) return false
  emit({
    type: "caption",
    text: i === 1 ? msg("Sudden Death next round!") : msg("%1 rounds until Sudden Death", i),
  })
  processState.delay = delaySDWarning
  processState.step++
  vars.LastSuddenDWarn = pre
  return true
}

// uGears.pas:569 stNTurn step
function stepNextTurn(): void {
  if (vars.isInMultiShoot) vars.isInMultiShoot = false
  else {
    const cur = vars.CurrentHedgehog as THedgehog
    if (cur.Gear !== null && (cur.Gear.State & gstAttacked) === 0 && cur.MultiShootAttacks > 0)
      OnUsedAmmo(cur)
    EndTurnCleanup()
    FreeActionsList() // could send -left, -right and similar commands, so before /nextturn
    ParseCommand("/nextturn")
    SwitchHedgehog()
    AfterSwitchHedgehog()
    emit({ type: "turnStart", hogUid: ((vars.CurrentHedgehog as THedgehog).Gear as TGear).uid })
    vars.bBetweenTurns = false
    processState.NewTurnTick = (vars.GameTicks + 1) >>> 0
  }
  processState.step = TStep.stInit
}

// uGears.pas:376 one state of the between-turns machine (only while all gears are inactive)
function stepMachine(): void {
  const p = processState
  switch (p.step) {
    case TStep.stInit:
      p.delay = delayInit
      p.step++
      break
    case TStep.stDelay1:
    case TStep.stDelay2:
    case TStep.stDelay3:
    case TStep.stDelay4:
      if (DoDelay()) p.step++
      break
    case TStep.stTurnStats:
      if (notBetween()) TurnStats()
      p.step++
      break
    case TStep.stChWin1:
    case TStep.stChWin2:
      CheckForWin()
      p.step++
      break
    case TStep.stTurnReact:
      if (notBetween()) {
        TurnReaction()
        TurnStatsReset()
        p.delay = delayTurnReact
        p.step++
      } else p.step += 2
      break
    default:
      stepMachineLate()
  }
}

function startWaterRise(): void {
  if (statsState.TotalRoundsPre === vars.cSuddenDTurns + 1) vars.bWaterRising = true
  if (vars.bWaterRising && vars.cWaterRise > 0) {
    vars.bDuringWaterRise = true
    AddGear(0, 0, TGearType.gtWaterUp, 0, _0, _0, 0).Tag = vars.cWaterRise
  }
}

function stepDamage(): void {
  const p = processState
  if (p.step === TStep.stSweep) {
    if (sweepDirty()) {
      SetAllToActive()
      p.step = TStep.stChDmg
    } else p.step++
  } else if (CheckNoDamage()) p.step++
  else {
    p.delay = notBetween() ? delayDamageTagShort : delayDamageTagFull
    p.step = TStep.stDelay1
  }
}

function stepMachineLate(): void {
  const p = processState
  switch (p.step) {
    case TStep.stChDmg:
    case TStep.stSweep:
      stepDamage()
      break
    case TStep.stWater:
      if (notBetween()) {
        startWaterRise()
        p.step++
      } else {
        p.step += 2
      }
      break
    case TStep.stChWin3:
      CheckForWin()
      vars.bDuringWaterRise = false
      p.step++
      break
    case TStep.stChKing:
      if (!vars.isInMultiShoot && CheckMinionsDie()) p.step = TStep.stChDmg
      else p.step++
      break
    case TStep.stSuddenDeath:
      stepSuddenDeath()
      break
    case TStep.stHealth:
      if (vars.bBetweenTurns || vars.isInMultiShoot || statsState.TotalRoundsReal === -1) p.step++
      else {
        vars.bBetweenTurns = true
        HealthMachine()
        p.step = TStep.stChDmg
      }
      break
    case TStep.stSpawn:
      if (vars.isInMultiShoot) {
        p.step += 2
      } else {
        SpawnBoxOfSmth()
        p.delay = delayFinal
        p.step++
      }
      break
    case TStep.stNTurn:
      stepNextTurn()
      break
    default:
      break // earlier steps run in stepMachine
  }
}

// uGears.pas:586 allow the next attack, ask for a target if needed
function infAttackReset(cur: THedgehog, g: TGear): void {
  if (
    (g.State & gstAttacked) !== 0 &&
    ((vars.Ammoz[cur.CurAmmoType]?.Ammo.Propz ?? 0) & ammoprop_NeedTarget) !== 0
  ) {
    g.State |= gstChooseTarget
    vars.isCursorVisible = true
  }
  g.State &= ~gstAttacked
}

// uGears.pas:586 gfInfAttack inactivity handling while gears move
function infAttackStep(): void {
  const p = processState
  const cur = vars.CurrentHedgehog
  if (p.delay2 === 0) {
    p.delay2 = vars.cInactDelay * 50
    return
  }
  p.delay2--
  const g = cur?.Gear
  if (cur && p.delay2 % vars.cInactDelay === 0 && g && !cur.Unplaced && !vars.PlacingHogs) {
    infAttackReset(cur, g)
  }
  if (p.delay2 !== 0) return
  if (g && (g.State & gstAttacked) === 0 && vars.CurAmmoGear === null) sweepDirty()
  if (!g || (g.State & gstHHDriven) === 0 || g.Damage === 0) CheckNoDamage()
  const alive = vars.ClansArray.slice(0, vars.ClansCount).filter((c) => c.ClanHealth > 0).length
  if (alive <= 1 && !gf(gfOneClanMode)) {
    p.step = TStep.stChDmg
    if (vars.TagTurnTimeLeft === 0) vars.TagTurnTimeLeft = vars.TurnTimeLeft
    vars.GameOver = true
    vars.TurnTimeLeft = 0
  }
}

// uGears.pas:610 hurry/countdown sound for the remaining turn time
function countdownSound(t: number): void {
  if (t === 5000 && vars.cHedgehogTurnTime >= 10_000) {
    PlaySound(TSound.sndHurry, vars.CurrentTeam?.voicepack)
  } else if (t === 4000) {
    PlaySound(TSound.sndCountdown4)
  } else if (t === 3000) {
    PlaySound(TSound.sndCountdown3)
  } else if (t === 2000) {
    PlaySound(TSound.sndCountdown2)
  } else if (t === 1000) {
    PlaySound(TSound.sndCountdown1)
  }
}

// uGears.pas:610 turn clock and countdown sounds
function tickClock(): void {
  const cur = vars.CurrentHedgehog as THedgehog
  if (!IsClockRunning()) return
  if (
    vars.cHedgehogTurnTime > vars.TurnTimeLeft &&
    cur.Gear !== null &&
    (cur.Gear.State & gstAttacked) === 0 &&
    !vars.IsGetAwayTime &&
    vars.ReadyTimeLeft === 0
  ) {
    countdownSound(vars.TurnTimeLeft)
  }
  if (vars.ReadyTimeLeft > 0) {
    if (vars.ReadyTimeLeft === 2000 && !vars.PlacingHogs)
      AddVoice(TSound.sndComeonthen, vars.CurrentTeam?.voicepack)
    vars.ReadyTimeLeft--
  } else vars.TurnTimeLeft--
}

function stirGenericFallers(): void {
  const s = landState
  for (let t = vars.GearsList; t !== null; t = t.NextGear) {
    if (t.Kind !== TGearType.gtGenericFaller || t.Tag !== 1) continue
    t.Active = true
    t.X = int2hwFloat(GetRandom(s.rightX - s.leftX) + s.leftX)
    t.Y = int2hwFloat(GetRandom(s.LAND_HEIGHT - s.topY) + s.topY)
    t.dX = hwSub(_90, hwMul(GetRandomf(), _360))
    t.dY = hwSub(_90, hwMul(GetRandomf(), _360))
  }
}

// uGears.pas:226 handle one gear of the list
function processGear(g: TGear): void {
  if ((g.Message & gmDelete) === 0) {
    if ((g.Message & gmRemoveFromList) !== 0) {
      RemoveGearFromList(g)
      if ((g.Message & gmAddToList) !== 0) InsertGearToList(g)
      g.Message &= ~(gmRemoveFromList | gmAddToList)
    }
    if (g.Active) g.doStep?.(g)
  } else {
    DeleteGear(g)
  }
}

// uGears.pas:226 turn skipped by command
function applySkipFlag(): void {
  if (vars.TagTurnTimeLeft === 0) vars.TagTurnTimeLeft = vars.TurnTimeLeft
  vars.TurnTimeLeft = 0
  processState.skipFlag = false
  const cur = vars.CurrentHedgehog
  if (cur) cur.Team.stats.TurnSkips++
}

// uGears.pas:226 one 1 ms game tick
export function ProcessGears(): void {
  let stirFallers = false
  const prevtime = vars.TurnTimeLeft
  vars.PrvInactive = vars.AllInactive
  vars.AllInactive = true
  if (vars.StepSoundTimer > 0) vars.StepSoundTimer--
  let t = vars.GearsList
  while (t !== null) {
    const g = t
    t = g.NextGear
    if (
      (vars.GameTicks & 0x1f_ff) === 0 &&
      g.Kind === TGearType.gtCase &&
      g.Pos !== posCaseHealth
    ) {
      stirFallers = true
    }
    processGear(g)
  }
  if (stirFallers) stirGenericFallers()
  if (vars.AllInactive) stepMachine()
  else if (gf(gfInfAttack)) infAttackStep()
  if (vars.TurnTimeLeft > 0) tickClock()
  if (processState.skipFlag) applySkipFlag()
  hiTicksStep()
  AddRandomness(vars.CheckSum)
  vars.TurnClockActive = prevtime !== vars.TurnTimeLeft
  vars.GameTicks = (vars.GameTicks + 1) >>> 0
  if (vars.OuchTauntTimer > 0) vars.OuchTauntTimer--
}

// uGears.pas:630 gfResetHealth: heal a hog back to its initial health
function healToInitial(g: TGear): void {
  if (g.Health >= hhOf(g).InitialHealth) return
  const i = hhOf(g).InitialHealth - g.Health
  g.Health = hhOf(g).InitialHealth
  if (i > 0) HHHeal(hhOf(g), i, false)
}

// uGears.pas:630 clear per-turn hog effects of the current team
function resetCurrentTeamEffects(): void {
  for (const hh of vars.CurrentTeam?.Hedgehogs ?? []) {
    if (hh.Gear === null) continue
    if (!gf(gfInvulnerable)) hh.Effects[THogEffect.heInvulnerable] = 0
    if (hh.Effects[THogEffect.heArtillery] === 2) hh.Effects[THogEffect.heArtillery] = 0
  }
}

// uGears.pas:630
export function EndTurnCleanup(): void {
  vars.SpeechText = "" // in case it has not been consumed
  if (!gf(gfLowGravity)) {
    vars.cGravity = hwMulI(vars.cMaxWindSpeed, 2)
    vars.cGravityf = 0.000_25 * 2 // NOSONAR
    vars.cLowGravity = false
  }
  if (!gf(gfVampiric)) vars.cVampiric = false
  vars.cDamageModifier = _1
  if (!gf(gfLaserSight)) {
    vars.cLaserSighting = false
    vars.cLaserSightingSniper = false
  }
  resetCurrentTeamEffects()
  for (let g = vars.GearsList; g !== null; g = g.NextGear) {
    g.PortalCounter = 0
    if (gf(gfResetHealth) && g.Kind === TGearType.gtHedgehog) healToInitial(g)
  }
  if (gf(gfResetWeps) && !vars.PlacingHogs && !vars.PlacingKings) ResetWeapons()
  if (gf(gfResetHealth)) {
    for (let i = 0; i < vars.TeamsCount; i++) RecountTeamHealth(vars.TeamsArray[i] as TTeam)
  }
}

// place cnt gears of kind with FindPlace, stop after 4 failures in a row (uGears.pas:767)
function placeMany(kind: TGearType, cnt: number, addCI: boolean): void {
  let unplaced = 0
  for (let i = 0; i < cnt && unplaced < 4; i++) {
    const g = FindPlace(AddGear(0, 0, kind, 0, _0, _0, 0), false, 0, landState.LAND_WIDTH)
    if (g === null) unplaced++
    else {
      unplaced = 0
      if (addCI) AddCI(g)
    }
  }
}

// uUtils.pas CalcWorldWrap
function CalcWorldWrap(X: number, radius: number): number {
  const s = landState
  if (s.WorldEdge === TWorldEdge.weWrap) {
    if (X < s.leftX) return X + (s.rightX - s.leftX)
    if (X > s.rightX) return X - (s.rightX - s.leftX)
  } else if (s.WorldEdge === TWorldEdge.weBounce) {
    if (X - radius < s.leftX) return s.leftX + radius
    if (X + radius > s.rightX) return s.rightX - radius
  }
  return X
}

// is any hog inside the air mine's seek radius (Angle)?
function airMineNearHog(Gear: TGear): boolean {
  for (let t = 0; t < vars.TeamsCount; t++) {
    for (const hh of (vars.TeamsArray[t] as TTeam).Hedgehogs) {
      if (!hh.Gear) continue
      if (airMineSeeks(Gear, hh.Gear)) return true
    }
  }
  return false
}

// is the hog gear inside the air mine's seek radius (Angle)?
function airMineSeeks(Gear: TGear, hog: TGear): boolean {
  const rdx = hwSub(Gear.X, hog.X)
  const rdy = hwSub(Gear.Y, hog.Y)
  return (
    Gear.Angle < 0xff_ff_ff_ff &&
    (rdx.Round + rdy.Round) >>> 0 < Gear.Angle &&
    hwRound(hwAdd(hwSqr(rdx), hwSqr(rdy))) < Gear.Angle * Gear.Angle
  )
}

// uGears.pas:803 random spot for an air mine (RNG order: x then y)
function randomAirMineSpot(): [number, number] {
  const s = landState
  const rx =
    s.hasBorder || s.WorldEdge === TWorldEdge.weBounce
      ? s.leftX + GetRandom(s.rightX - s.leftX - 16) + 8
      : s.leftX + GetRandom(s.rightX - s.leftX + 400) - 200
  const ry = s.hasBorder
    ? s.topY + GetRandom(s.LAND_HEIGHT - s.topY - 16) + 8
    : s.topY + GetRandom(s.LAND_HEIGHT - s.topY + 400) - 200
  return [rx, ry]
}

// uGears.pas:803 is the spot free of land and collisions?
function airMineSpotFree(Gear: TGear, rx: number, ry: number): boolean {
  return (
    CheckLandValue(rx, ry, 0xff_ff) &&
    TestCollisionYwithGear(Gear, -1) === 0 &&
    TestCollisionXwithGear(Gear, 1) === 0 &&
    TestCollisionXwithGear(Gear, -1) === 0 &&
    TestCollisionYwithGear(Gear, 1) === 0
  )
}

// uGears.pas:803 air mines at random free spots away from hogs
function placeAirMines(): void {
  if (vars.cAirMines <= 0) return
  let Gear = AddGear(0, 0, TGearType.gtAirMine, 0, _0, _0, 0)
  let i = 0
  let p = 0
  for (let j = 0; i < vars.cAirMines && j < 1000 * vars.cAirMines; j++) {
    p = 0
    const [rx, ry] = randomAirMineSpot()
    Gear.X = int2hwFloat(CalcWorldWrap(rx, Gear.Radius))
    Gear.Y = int2hwFloat(ry)
    if (!airMineSpotFree(Gear, rx, ry) || airMineNearHog(Gear)) {
      p = 1
      continue
    }
    i++
    if (i < vars.cAirMines) Gear = AddGear(0, 0, TGearType.gtAirMine, 0, _0, _0, 0)
  }
  if (p !== 0) DeleteGear(Gear)
}

// uGears.pas:759
export function AddMiscGears(): void {
  const s = landState
  AddGear(0, 0, TGearType.gtATStartGame, 0, _0, _0, 2000)
  placeMany(TGearType.gtMine, vars.cLandMines, false)
  placeMany(TGearType.gtExplosives, vars.cExplosives, true)
  placeAirMines()
  if (gf(gfLowGravity)) {
    vars.cGravity = vars.cMaxWindSpeed
    vars.cGravityf = 0.000_25 // NOSONAR
    vars.cLowGravity = true
  }
  if (gf(gfVampiric)) vars.cVampiric = true
  if (gf(gfInvulnerable)) makeAllInvulnerable()
  if (gf(gfLaserSight)) vars.cLaserSighting = true
  for (let i = Math.trunc((s.LAND_WIDTH * s.LAND_HEIGHT) / 524_288) + 2; i >= 0; i--) {
    const rx = GetRandom(s.rightX - s.leftX) + s.leftX
    const ry = GetRandom(s.LAND_HEIGHT - s.topY) + s.topY
    const rdx = hwSub(_90, hwMul(GetRandomf(), _360))
    const rdy = hwSub(_90, hwMul(GetRandomf(), _360))
    AddGear(rx, ry, TGearType.gtGenericFaller, gstInvisible, rdx, rdy, 0xff_ff_ff_ff).Tag = 1
  }
  // shortcut: snow flakes (cSnow themes) arrive with visual gears in Phase 5
}

// uGears.pas:759 gfInvulnerable: every hog starts invulnerable
function makeAllInvulnerable(): void {
  for (const clan of vars.ClansArray.slice(0, vars.ClansCount)) {
    for (const team of clan.Teams.slice(0, clan.TeamsNumber) as TTeam[]) {
      for (const hh of team.Hedgehogs) hh.Effects[THogEffect.heInvulnerable] = 1
    }
  }
}

// uGears.pas:908 hogs of a clan with a gear, shuffled
function shuffledClanHogs(clan: TClan): THedgehog[] {
  const clar: THedgehog[] = []
  for (const team of clan.Teams.slice(0, clan.TeamsNumber) as TTeam[]) {
    for (const hh of team.Hedgehogs) if (hh.Gear) clar.push(hh)
  }
  for (let i = 0; i < clar.length; i++ /* NOSONAR */) {
    const j = GetRandom(clar.length)
    const k = GetRandom(clar.length)
    if (clar[j] !== clar[k]) [clar[j], clar[k]] = [clar[k] as THedgehog, clar[j] as THedgehog]
  }
  return clar
}

// uGears.pas:908 shuffle hogs per clan, then sort spawn positions left to right by clan
function SortHHsByClan(): void {
  const ar: THedgehog[] = []
  for (const clan of vars.SpawnClansArray.slice(0, vars.ClansCount) as TClan[]) {
    ar.push(...shuffledClanHogs(clan))
  }
  let n = ar.length - 1
  do {
    let newn = 0
    for (let i = 1; i <= n; i++) {
      const g1 = (ar[i - 1] as THedgehog).Gear as TGear
      const g2 = (ar[i] as THedgehog).Gear as TGear
      if (hwRound(g1.X) > hwRound(g2.X)) {
        ;[g1.X, g2.X] = [g2.X, g1.X]
        ;[g1.Y, g2.Y] = [g2.Y, g1.Y]
        newn = i
      }
    }
    n = newn
  } while (n !== 0)
}

const unpositioned = (hh: THedgehog): boolean =>
  hh.Gear !== null && hh.Gear.X.Round === 0 && hh.Gear.X.Frac === 0

// uGears.pas:1003 place one hog in clan p's section [t, t + w]
function placeSectionHog(hh: THedgehog, p: number, t: number, w: number): void {
  if (vars.PlacingHogs) {
    hh.Unplaced = true
  } else {
    FindPlace(hh.Gear as TGear, false, t, t + w, true)
  }
  if (vars.PlacingKings && hh.King) hh.UnplacedKing = true
  const g = hh.Gear
  if (!g) return
  g.Pos = GetRandom(49)
  const outer = landState.WorldEdge !== TWorldEdge.weWrap && (p === 0 || p === vars.ClansCount - 1)
  const neg = outer ? p !== 0 : GetRandom(2) === 1
  g.dX = hw(neg, g.dX.Round, g.dX.Frac)
}

// uGears.pas:1003 one clan per equal-width map section
function assignBySections(): void {
  const s = landState
  let t = s.leftX
  const w = Math.trunc(s.playWidth / vars.ClansCount)
  for (let p = 0; p < vars.ClansCount; p++) {
    const clan = vars.SpawnClansArray[p] as TClan
    for (const team of clan.Teams.slice(0, clan.TeamsNumber) as TTeam[]) {
      for (const hh of team.Hedgehogs) {
        if (unpositioned(hh)) placeSectionHog(hh, p, t, w)
      }
    }
    t += w
  }
}

// uGears.pas:1031 all hogs mixed, random order
function assignMixed(): void {
  const s = landState
  const ar: THedgehog[] = []
  for (let p = 0; p < vars.TeamsCount; p++)
    for (const hh of (vars.TeamsArray[p] as TTeam).Hedgehogs) if (unpositioned(hh)) ar.push(hh)
  let Count = ar.length
  while (Count > 0) {
    const i = GetRandom(Count)
    const hh = ar[i] as THedgehog
    if (vars.PlacingHogs) hh.Unplaced = true
    else FindPlace(hh.Gear as TGear, false, s.leftX, s.rightX, true)
    if (vars.PlacingKings && hh.King) hh.UnplacedKing = true
    const g = hh.Gear
    if (g) g.dX = hw(hwRound(g.X) > s.leftX + Math.trunc(s.playWidth / 2), g.dX.Round, g.dX.Frac)
    ar[i] = ar[Count - 1] as THedgehog
    Count--
  }
}

// uGears.pas:978 run fn for every hog gear carrying gsttmpFlag (hogs placed on the border)
function forEachFlaggedHog(fn: (g: TGear) => void): void {
  for (let p = 0; p < vars.TeamsCount; p++) {
    for (const hh of (vars.TeamsArray[p] as TTeam).Hedgehogs) {
      const g = hh.Gear
      if (g && (g.State & gsttmpFlag) !== 0) fn(g)
    }
  }
}

// uGears.pas:1078 flower under a hog that got a hole carved (sprTargetBee), hog on top of it
function placeFlower(g: TGear): void {
  const s = landState
  const { w, h } = spriteFrameSize(TSprite.sprTargetBee)
  let x = hwRound(g.X) - Math.trunc(w / 2)
  const y = Math.max(hwRound(g.Y) - Math.trunc(h / 2), s.topY)
  x = s.hasBorder
    ? Math.max(Math.min(x, s.rightX - w - cBorderWidth), s.leftX + cBorderWidth)
    : Math.max(Math.min(x, s.rightX - w), s.leftX)
  ForcePlaceOnLand(x, y, TSprite.sprTargetBee, { Frame: 0, LandFlags: lfBasic })
  g.Y = int2hwFloat(hwRound(g.Y) - Math.trunc(h / 2) - g.Radius)
  AddCI(g)
  g.State &= ~gsttmpFlag
}

// uGears.pas:978
export function AssignHHCoords(): void {
  if (gf(gfPlaceHog)) vars.PlacingHogs = true
  else if (gf(gfKing)) vars.PlacingKings = true
  const divide = gf(gfDivideTeams)
  const sectionDivide = divide && (landState.cMapGen === TMapGen.mgForts || vars.ClansCount === 2)
  if (sectionDivide) assignBySections()
  else assignMixed()
  forEachFlaggedHog((g) => {
    emit({ type: "landChanged", rect: DrawExplosion(hwRound(g.X), hwRound(g.Y), 50) })
  })
  forEachFlaggedHog(placeFlower)
  if (divide && !sectionDivide) SortHHsByClan()
}

// uGears.pas:1238
export function StartSuddenDeath(): void {
  if (vars.SuddenDeath) return
  vars.SuddenDeath = true
  vars.SuddenDeathActive = true
  if (vars.cHealthDecrease !== 0) {
    vars.SuddenDeathDmg = true
    vars.ScreenFade = TScreenFade.sfFromWhite
    vars.ScreenFadeValue = sfMax
    vars.ScreenFadeSpeed = 1
    ChangeToSDClouds()
    ChangeToSDFlakes()
  }
  const tardis = vars.Ammoz[TAmmoType.amTardis]
  if (tardis) {
    tardis.SkipTurns = 9999
    tardis.Probability = 0
  }
  emit({ type: "caption", text: msg("Sudden Death!") })
  PlaySound(TSound.sndSuddenDeath)
}

// uGears.pas:1273
export function GearByUID(uid: number): TGear | null {
  if (uid === 0) return null
  if (vars.lastGearByUID?.uid === uid) return vars.lastGearByUID
  for (let g = vars.GearsList; g !== null; g = g.NextGear) {
    if (g.uid === uid) {
      vars.lastGearByUID = g
      return g
    }
  }
  return null
}

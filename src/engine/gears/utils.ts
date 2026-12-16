// Port of uGearsUtils.pas (phase 4 subset: explosions, damage, drowning, placement, stepping).
// Visual gears (bubbles, chunks, dust, splashes) are render-only and become events or are skipped.

import { AwareOfExplosion } from "../ai/misc.ts"
import {
  CalcSlopeBelowGear,
  CheckAllGearsLineCollision,
  CheckCacheCollision,
  CheckCoordInWater,
  CheckGearsCollision,
  DeleteCI,
  TestCollisionX,
  TestCollisionXwithGear,
  TestCollisionXwithXYShift,
  TestCollisionY,
  TestCollisionYwithGear,
  type TGearArray,
  UpdateHitOrder,
} from "../collisions.ts"
import {
  cHHRadius,
  cMaxHHIndex,
  cMaxHogHealth,
  EXPLAutoSound,
  EXPLDoNotTouchAny,
  EXPLDoNotTouchHH,
  EXPLDontDraw,
  EXPLForceDraw,
  EXPLNoDamage,
  EXPLNoGfx,
  EXPLPoisoned,
  gfInvulnerable,
  gfKarma,
  gfSolidLand,
  gmAllStoppable,
  gmHJump,
  gmLJump,
  gstAnimation,
  gstAttacking,
  gstCollision,
  gstDrowning,
  gstHHDeath,
  gstHHDriven,
  gstHHHJump,
  gstHHJumping,
  gstInBounceEdge,
  gstInvisible,
  gstLoser,
  gstMoving,
  gstNoDamage,
  gstNotKickable,
  gstSubmersible,
  gsttmpFlag,
  gstWait,
  gstWinner,
  lfIce,
  lfLandMask,
  ouchDmg,
} from "../consts.ts"
import { GetEventString, TEventId } from "../eventStrings.ts"
import { emit, PlaySound, visualRandom } from "../events.ts"
import {
  Distance,
  hw,
  hwAbs,
  hwAdd,
  hwDiv,
  hwDivI,
  type hwFloat,
  hwFloat2Float,
  hwGt,
  hwLt,
  hwMul,
  hwMulI,
  hwNeg,
  hwRound,
  hwSign,
  hwSqr,
  hwSub,
  int2hwFloat,
  isZero,
  SignAs,
} from "../fixed.ts"
import {
  _0,
  _0_4,
  _0_5,
  _0_01,
  _0_25,
  _0_87,
  _0_001,
  _0_004,
  _0_005,
  _0_0002,
  _1,
  _1_5,
  _1_9,
  _2,
  _3,
  _4,
  _5,
  _6,
  _90,
  _256,
  _360,
  cHHKick,
} from "../fixedConsts.ts"
import { DrawExplosion } from "../land/graphics.ts"
import { landState } from "../land/land.ts"
import { GetRandom, GetRandomf } from "../random.ts"
import { HedgehogDamaged, HedgehogPoisoned } from "../stats.ts"
import { RecountTeamHealth } from "../teams.ts"
import {
  TDamageSource,
  TGearType,
  THogEffect,
  TSound,
  TVisualGearType,
  TWorldEdge,
} from "../types.ts"
import { vars } from "../variables.ts"
import { KickFlakes } from "../visual/particles.ts"
import { AddVisualGear, type TVisualGear } from "../visual/visualGears.ts"
import type { TGear, THedgehog } from "./gear.ts"
import { doStepDrowningGear } from "./handlers/falling.ts"
import { DeleteGear } from "./list.ts"

const cVisibleWater = 128 // uConsts.pas:172

const explosionKinds = new Set<TGearType>([
  TGearType.gtHedgehog,
  TGearType.gtMine,
  TGearType.gtBall,
  TGearType.gtMelonPiece,
  TGearType.gtGrenade,
  TGearType.gtClusterBomb,
  TGearType.gtSMine,
  TGearType.gtAirMine,
  TGearType.gtCase,
  TGearType.gtTarget,
  TGearType.gtFlame,
  TGearType.gtKnife,
  TGearType.gtExplosives,
])

const invulnerable = (g: TGear): boolean =>
  (g.Hedgehog?.Effects[THogEffect.heInvulnerable] ?? 0) !== 0

// explosion damage before ModifyDamage: dmgBase - distance if roughly in range
function rawExplosionDmg(g: TGear, fX: hwFloat, fY: hwFloat, dmgBase: number) {
  const tdX = hwSub(g.X, fX)
  const tdY = hwSub(g.Y, fY)
  let dmg = 0
  if (((tdX.Round + tdY.Round + 2) | 0) < dmgBase) dmg = dmgBase - hwRound(Distance(tdX, tdY)) // NOSONAR LongInt wrap
  return { tdX, tdY, dmg }
}

function explosionShove(g: TGear, dmg: number, tdX: hwFloat, tdY: hwFloat): void {
  DeleteCI(g)
  const kick = hwAdd(hwMulI(_0_005, dmg), cHHKick)
  const dens = hwDiv(g.Density, _3)
  g.dX = hwAdd(g.dX, hwDiv(SignAs(kick, tdX), dens))
  g.dY = hwAdd(g.dY, hwDiv(SignAs(kick, tdY), dens))
  g.State = (g.State | gstMoving) & ~gstLoser
  if (g.Kind === TGearType.gtKnife) g.State &= ~gstCollision
  if (g.Kind === TGearType.gtHedgehog && !invulnerable(g)) {
    g.State = (g.State | gstMoving) & ~(gstHHJumping | gstHHHJump)
    if (!vars.GameOver) g.State &= ~gstWinner
  }
  g.Active = true
  if (g.Kind !== TGearType.gtFlame) vars.FollowGear = g
  if (g.Kind === TGearType.gtAirMine) {
    g.Tag = 1
    g.FlightTime = 5000
  }
}

function explosionPoison(g: TGear, AttackingHog: THedgehog | null): void {
  const hh = g.Hedgehog
  if (
    hh?.Effects[THogEffect.heInvulnerable] !== 0 ||
    hh.Effects[THogEffect.heFrozen] !== 0 ||
    (g.State & gstHHDeath) !== 0
  )
    return
  if (hh.Effects[THogEffect.hePoisoned] === 0) {
    emit({ type: "caption", text: GetEventString(TEventId.eidPoisoned, hh.Name) })
    HedgehogPoisoned(g, AttackingHog)
  }
  hh.Effects[THogEffect.hePoisoned] = 5
}

function explodeGear(
  g: TGear,
  fX: hwFloat,
  fY: hwFloat,
  dmgBase: number,
  Radius: number,
  AttackingHog: THedgehog | null,
  Mask: number,
): void {
  const { tdX, tdY, dmg: raw } = rawExplosionDmg(g, fX, fY, dmgBase)
  if (raw <= 1) return
  const dmg = ModifyDamage(Math.min(Math.trunc(raw / 2), Radius), g)
  if ((Mask & EXPLNoDamage) === 0) {
    if (g.Kind !== TGearType.gtHedgehog || !invulnerable(g))
      ApplyDamage(g, AttackingHog, dmg, TDamageSource.dsExplosion)
    else g.State |= gstWinner
  }
  if (
    (Mask & EXPLDoNotTouchAny) === 0 &&
    ((Mask & EXPLDoNotTouchHH) === 0 || g.Kind !== TGearType.gtHedgehog)
  )
    explosionShove(g, dmg, tdX, tdY)
  if ((Mask & EXPLPoisoned) !== 0 && g.Kind === TGearType.gtHedgehog)
    explosionPoison(g, AttackingHog)
}

function explodeGrave(g: TGear, fX: hwFloat, fY: hwFloat, dmgBase: number, Radius: number): void {
  const { dmg: raw } = rawExplosionDmg(g, fX, fY, dmgBase)
  if (raw <= 1) return
  const dmg = ModifyDamage(Math.min(Math.trunc(raw / 2), Radius), g)
  g.dY = hwMulI(hw(true, _0_004.Round, _0_004.Frac), dmg)
  g.Active = true
}

// uGearsUtils.pas:90 damage every gear in reach of one explosion
function explodeAllGears(
  fX: hwFloat,
  fY: hwFloat,
  dmgBase: number,
  Radius: number,
  AttackingHog: THedgehog | null,
  Mask: number,
): void {
  for (let g = vars.GearsList; g !== null; g = g.NextGear) {
    if ((g.State & gstNoDamage) !== 0) continue
    if (explosionKinds.has(g.Kind)) {
      explodeGear(g, fX, fY, dmgBase, Radius, AttackingHog, Mask)
    } else if (g.Kind === TGearType.gtGrave && (Mask & EXPLDoNotTouchAny) === 0) {
      explodeGrave(g, fX, fY, dmgBase, Radius)
    }
  }
}

// uGearsUtils.pas:90 (visual tint and gfx are the view's job)
// uGearsUtils.pas:100
// shortcut: the explosion Tint is not ported
function addExplosionGfx(X: number, Y: number, Radius: number, Mask: number): void {
  if ((Mask & EXPLNoGfx) !== 0) return
  if (CheckCoordInWater(X, Y - Radius)) {
    const cnt = 2 * Radius
    for (let i = Math.trunc((Radius * Radius) / 4); i >= 0; i--) {
      const bubble = AddVisualGear(
        X - Radius + visualRandom(cnt),
        Y - Radius + visualRandom(cnt),
        TVisualGearType.vgtBubble,
      )
      if (bubble) bubble.dY = 0.1 + visualRandom(20) / 10
    }
  } else if (Radius > 50) {
    AddVisualGear(X, Y, TVisualGearType.vgtBigExplosion)
  } else if (Radius > 10) {
    AddVisualGear(X, Y, TVisualGearType.vgtExplosion)
  }
}

// uGearsUtils.pas:224 erase the land and throw debris chunks (about 2 16x16 circles of erased pixels each)
function drawExplosionCrater(x: number, Y: number, Radius: number, Mask: number): void {
  if ((Mask & EXPLDontDraw) !== 0) return
  if ((landState.GameFlags & gfSolidLand) !== 0 && (Mask & EXPLForceDraw) === 0) return
  const rect = DrawExplosion(x, Y, Radius)
  emit({ type: "landChanged", rect })
  const chunks = Math.trunc(rect.count / 1608)
  for (let i = 0; chunks > 0 && i <= chunks; i++) AddVisualGear(x, Y, TVisualGearType.vgtChunk)
}

export function doMakeExplosion(
  X: number,
  Y: number,
  Radius: number,
  AttackingHog: THedgehog | null,
  Mask: number,
): void {
  if (Radius > 25) KickFlakes(Radius, X, Y)
  addExplosionGfx(X, Y, Radius, Mask)
  if ((Mask & EXPLAutoSound) !== 0) PlaySound(TSound.sndExplosion)
  const dmgBase = (Radius << 1) + Math.trunc(cHHRadius / 2)
  let wrap = false
  let x = X
  do {
    const fX = int2hwFloat(x)
    const fY = int2hwFloat(Y)
    explodeAllGears(fX, fY, dmgBase, Radius, AttackingHog, Mask)
    drawExplosionCrater(x, Y, Radius, Mask)
    if (landState.WorldEdge !== TWorldEdge.weWrap || wrap) break
    if (x + (Radius + 5) > landState.rightX) {
      x -= landState.playWidth
      wrap = true
    } else if (x - (Radius + 5) < landState.leftX) {
      x += landState.playWidth
      wrap = true
    }
  } while (wrap)
  AwareOfExplosion(0, 0, 0)
}

// uGearsUtils.pas:257
export function ModifyDamage(dmg: number, Gear: TGear): number {
  let i = _1
  if (vars.CurrentHedgehog?.King) i = _1_5
  let r = hwMul(hwMulI(vars.cDamageModifier, dmg), i)
  r = hwMulI(r, vars.cDamagePercent)
  const hh = Gear.Hedgehog
  if (Gear.Kind === TGearType.gtHedgehog && hh && (hh.King || hh.Effects[THogEffect.heFrozen] > 0))
    r = hwMul(r, _0_5)
  return hwRound(hwMul(r, _0_01))
}

// uGearsUtils.pas:274
export function ApplyDamage(
  Gear: TGear,
  AttackerHog: THedgehog | null,
  Damage: number,
  Source: TDamageSource,
): void {
  if (Damage === 0) return
  const hh = Gear.Hedgehog
  if (Gear.Kind === TGearType.gtHedgehog && hh) {
    Gear.LastDamage = AttackerHog
    if (hh.Team.Clan) hh.Team.Clan.Flawless = false
    if ((Gear.State & gstHHDeath) === 0) {
      HHHurt(hh, Source, Damage)
      // uVisualGears.pas AddDamageTag: the view draws it only with the altDamage setting (cAltDamage)
      const tag = AddVisualGear(
        hwRound(Gear.X),
        hwRound(Gear.Y),
        TVisualGearType.vgtSmallDamageTag,
        Damage,
      )
      if (tag) tag.Hedgehog = hh
    }
    const tmpDmg = Math.min(Damage, Math.max(0, Gear.Health - Gear.Damage))
    const cur = vars.CurrentHedgehog
    if (cur?.Gear && Gear !== cur.Gear && tmpDmg >= 1) applyAttackerEffects(cur, tmpDmg)
    HedgehogDamaged(Gear, AttackerHog, Damage, false)
  } else Gear.Hedgehog = AttackerHog
  Gear.Damage += Damage
}

// uGearsUtils.pas:296 vampirism and karma of the current hog
function applyAttackerEffects(cur: THedgehog, tmpDmg: number): void {
  const curGear = cur.Gear as TGear
  if (vars.cVampiric) {
    let vampDmg = hwRound(hwMul(int2hwFloat(tmpDmg), hw(false, 0, 3_435_973_836))) // _0_8
    if (vampDmg >= 1) {
      vampDmg = IncHogHealth(cur, vampDmg)
      RecountTeamHealth(cur.Team)
      HHHeal(cur, vampDmg, true)
    }
  }
  if (
    (landState.GameFlags & gfKarma) !== 0 &&
    (landState.GameFlags & gfInvulnerable) === 0 &&
    cur.Effects[THogEffect.heInvulnerable] === 0
  ) {
    curGear.Karma += tmpDmg
    curGear.LastDamage = cur
    spawnHealthTagForHH(curGear, tmpDmg)
  }
}

// uGearsUtils.pas:344
export function spawnHealthTagForHH(HHGear: TGear, dmg: number): void {
  const tag = AddVisualGear(hwRound(HHGear.X), hwRound(HHGear.Y), TVisualGearType.vgtHealthTag, dmg)
  if (tag) tag.Hedgehog = HHGear.Hedgehog
  vars.AllInactive = false
  HHGear.Active = true
}

const ooff = [TSound.sndOoff1, TSound.sndOoff2, TSound.sndOoff3]
const cough = [TSound.sndPoisonCough, TSound.sndPoisonMoan]
const ow = [TSound.sndOw1, TSound.sndOw2, TSound.sndOw3, TSound.sndOw4]
const pick = (a: TSound[]): TSound => a[visualRandom(a.length)] as TSound

// uGearsUtils.pas:355
export function HHHurt(Hedgehog: THedgehog, Source: TDamageSource, Damage: number): void {
  if (Hedgehog.Effects[THogEffect.heFrozen] !== 0) return
  const vp = Hedgehog.Team.voicepack
  const bump: TDamageSource[] = [
    TDamageSource.dsFall,
    TDamageSource.dsBullet,
    TDamageSource.dsShove,
    TDamageSource.dsHammer,
  ]
  if (Damage >= ouchDmg && vars.OuchTauntTimer === 0 && bump.includes(Source)) {
    PlaySound(TSound.sndOuch, vp)
    vars.OuchTauntTimer = 1250
  } else if (Source === TDamageSource.dsFall || Source === TDamageSource.dsExplosion)
    PlaySound(pick(ooff), vp)
  else if (Source === TDamageSource.dsPoison) PlaySound(pick(cough), vp)
  else PlaySound(pick(ow), vp)
}

// uGearsUtils.pas:392 (particles are visual; caption only)
export function HHHeal(_Hedgehog: THedgehog, healthBoost: number, showMessage: boolean): void {
  if (healthBoost < 1) return
  if (showMessage) emit({ type: "caption", text: `+${healthBoost}` })
}

// uGearsUtils.pas:431
export function IncHogHealth(Hedgehog: THedgehog, healthBoost: number): number {
  const g = Hedgehog.Gear
  if (healthBoost < 1 || !g) return 0
  const oldHealth = g.Health
  g.Health = (g.Health + healthBoost) | 0 // NOSONAR LongInt wrap
  if (g.Health < 1 || g.Health > cMaxHogHealth) g.Health = cMaxHogHealth
  return g.Health - oldHealth
}

// uGearsUtils.pas:447
export function CheckHHDamage(Gear: TGear): void {
  if (!hwGt(Gear.dY, _0_4)) return
  const dmg = ModifyDamage(1 + hwRound(hwMulI(hwSub(Gear.dY, _0_4), 70)), Gear)
  PlaySound(
    Gear.Hedgehog?.Effects[THogEffect.heFrozen] === 0 ? TSound.sndBump : TSound.sndFrozenHogImpact,
  )
  if (dmg < 1) return
  if (invulnerable(Gear)) return
  ApplyDamage(Gear, Gear.LastDamage ?? vars.CurrentHedgehog, dmg, TDamageSource.dsFall)
}

// uGearsUtils.pas:480 (DirAngle is a Pascal real, render-only)
export function CalcRotationDirAngle(Gear: TGear): void {
  const dAngle =
    (Gear.dX.Round + Gear.dY.Round) / 2 +
    (Gear.dX.Frac / 0x1_00_00_00_00 + Gear.dY.Frac / 0x1_00_00_00_00)
  Gear.DirAngle += Gear.dX.isNegative ? -dAngle : dAngle
  if (Gear.DirAngle < 0) Gear.DirAngle += 360
  else if (Gear.DirAngle > 360) Gear.DirAngle -= 360
}

// uGearsUtils.pas:497
export function AddSplashForGear(Gear: TGear, justSkipping: boolean): void {
  const dist2surf = 4
  const s = landState
  let x = hwRound(Gear.X)
  let y = hwRound(Gear.Y)
  const distL = x - s.leftX
  const distR = s.rightX - x
  const distB = s.cWaterLine - y
  const minDist = s.WorldEdge === TWorldEdge.weSea ? Math.min(distB, distL, distR) : distB
  const isImpactH = minDist !== distB
  const isImpactRight = minDist === distR
  let speed: hwFloat
  if (isImpactH) {
    x = isImpactRight ? s.rightX - dist2surf : s.leftX + dist2surf
    speed = hwAbs(Gear.dX)
  } else {
    y = s.cWaterLine - dist2surf
    speed = hwAbs(Gear.dY)
  }
  const hwTmp = hwAbs(hwMul(Gear.Density, speed))
  if (justSkipping) PlaySound(TSound.sndSkip)
  else if (hwGt(hwTmp, _1)) PlaySound(TSound.sndSplash)
  else if (hwGt(hwTmp, _0_5)) PlaySound(TSound.sndSkip)
  else if (hwGt(hwTmp, _0_0002)) PlaySound(TSound.sndDroplet2)
  addSplashGfx(Gear, { x, y, isImpactH, isImpactRight, speed })
}

interface SplashSpot {
  x: number
  y: number
  isImpactH: boolean
  isImpactRight: boolean
  speed: hwFloat
}

// uGearsUtils.pas:572 splash angle, scale, offset and low-gravity duration; returns the scale
function setupSplash(splash: TVisualGear, Gear: TGear, p: SplashSpot): number {
  if (p.isImpactH) splash.Angle = p.isImpactRight ? -90 : 90
  const raw = Math.abs((hwFloat2Float(Gear.Density) / 3) * hwFloat2Float(p.speed))
  const scale = raw > 1 ? raw ** (1 / 3) : raw + (1 - raw) / 2
  splash.Scale = scale
  splash.Timer = scale > 1 ? Math.round(Math.min((scale * 0.0005) / vars.cGravityf, 4)) : 1
  if (scale > 1) {
    splash.X += p.isImpactH ? (p.isImpactRight ? 10 : -10) : 0 // NOSONAR
    splash.Y += p.isImpactH ? 0 : 10
  }
  splash.FrameTicks *= splash.Timer
  return scale
}

// uGearsUtils.pas:561 splash sprite plus ejected droplets
function addSplashGfx(Gear: TGear, p: SplashSpot): void {
  const splash = AddVisualGear(p.x, p.y, TVisualGearType.vgtSplash)
  if (!splash) return
  const vi = hwFloat2Float(p.speed)
  const vs = Math.abs(hwFloat2Float(p.isImpactH ? Gear.dY : Gear.dX))
  const scale = setupSplash(splash, Gear, p)
  const density = hwRound(Gear.Density)
  const maxDrops = Math.trunc((density * 3) / 2) + Math.round((vi + vs) * density * 6)
  const tone = scale > 1 ? scale ** (1 / 3) : scale
  const n = Math.max(
    Math.trunc(maxDrops / 3),
    Math.min(32, maxDrops > 0 ? visualRandom(maxDrops) : 0),
  )
  for (let i = n; i >= 0; i--) addDroplet(p, vi, vs, tone)
}

// uGearsUtils.pas:603 one droplet, dX/dY start random (uVisualGearsList.pas)
function addDroplet(p: SplashSpot, vi: number, vs: number, tone: number): void {
  const { x, y, isImpactH, isImpactRight } = p
  const d = isImpactH
    ? AddVisualGear(x, y - 3 + visualRandom(7), TVisualGearType.vgtDroplet)
    : AddVisualGear(x - 3 + visualRandom(7), y, TVisualGearType.vgtDroplet)
  if (!d) return
  if (isImpactH) {
    const tmp = d.dX
    d.dX = isImpactRight ? d.dY - vi / 5 : -d.dY + vi / 5
    d.dY = tmp * (1 + vs / 10)
  } else {
    d.dX *= 1 + vs / 10
    d.dY -= vi / 5
  }
  d.dX *= tone
  d.dY *= tone
}

// uGearsUtils.pas:645
export function DrownGear(Gear: TGear): void {
  Gear.doStep = doStepDrowningGear
  Gear.Timer = 5000
}

const bulletKinds = new Set<TGearType>([
  TGearType.gtSniperRifleShot,
  TGearType.gtShotgunShot,
  TGearType.gtDEagleShot,
  TGearType.gtSineGunShot,
  TGearType.gtMinigunBullet,
])

// uGearsUtils.pas:739 drowning of a non-submersible gear; returns true to skip splashes
function drownNonSubmersible(Gear: TGear): { exit: boolean } {
  Gear.State = gstDrowning
  if (Gear === vars.CurrentHedgehog?.Gear) vars.TurnTimeLeft = 0
  Gear.RenderTimer = false
  if (!bulletKinds.has(Gear.Kind)) {
    const hh = Gear.Hedgehog
    if (Gear.Kind === TGearType.gtHedgehog && hh) {
      if (hh.Effects[THogEffect.heResurrectable] !== 0) {
        ResurrectHedgehog(Gear)
        return { exit: true }
      }
      DrownGear(Gear)
      Gear.State &= ~gstHHDriven
      emit({
        type: "caption",
        text: GetEventString(hh.King ? TEventId.eidKingDied : TEventId.eidDrowned, hh.Name),
      })
    } else DrownGear(Gear)
  }
  return { exit: Gear.Kind === TGearType.gtFlake }
}

// uGearsUtils.pas:773 did a submersible gear just penetrate the surface?
function submersibleImpact(Gear: TGear, dist2Water: number, isDirH: boolean): boolean {
  const s = landState
  if (
    dist2Water + Math.trunc(Gear.Radius / 2) < 0 ||
    Math.abs(dist2Water + Gear.Radius) >= Gear.Radius
  )
    return false
  if (isDirH) {
    const tmp = hwRound(hwSub(Gear.X, Gear.dX))
    if (Math.abs(tmp - s.leftX) < Math.abs(tmp - s.rightX))
      return Math.abs(tmp - s.leftX) >= Gear.Radius && Gear.dX.isNegative
    return Math.abs(tmp - s.rightX) >= Gear.Radius && !Gear.dX.isNegative
  }
  const tmp = Math.abs(s.cWaterLine - hwRound(hwSub(Gear.Y, Gear.dY)))
  return tmp >= Gear.Radius && !Gear.dY.isNegative
}

function respawnOrDelete(Gear: TGear): void {
  const s = landState
  if (Gear.Kind === TGearType.gtGenericFaller) {
    Gear.X = int2hwFloat(GetRandom(s.rightX - s.leftX) + s.leftX)
    Gear.Y = int2hwFloat(GetRandom(s.LAND_HEIGHT - s.topY) + s.topY)
    Gear.dX = hwSub(_90, hwMul(GetRandomf(), _360))
    Gear.dY = hwSub(_90, hwMul(GetRandomf(), _360))
  } else DeleteGear(Gear)
}

// uGearsUtils.pas:652 (Pascal var param: a deleted gear is reported via return value only)
export function CheckGearDrowning(Gear: TGear): boolean {
  const s = landState
  const X = hwRound(Gear.X)
  const Y = hwRound(Gear.Y)
  let dist2Water = s.cWaterLine - (Y + Gear.Radius)
  let isDirH = false
  if (s.WorldEdge === TWorldEdge.weSea) {
    const tmp = dist2Water
    dist2Water = Math.min(
      dist2Water,
      Math.min(X - Gear.Radius - s.leftX, s.rightX - (X + Gear.Radius)),
    )
    isDirH = tmp !== dist2Water
  }
  if (dist2Water >= 0) return false
  if ((Gear.State & gstInvisible) !== 0) {
    respawnOrDelete(Gear)
    return true
  }
  const isSubmersible = isGearSubmersible(Gear)
  let result = false
  let isImpact = false
  let isSkip = false
  const fast = hwGt(hwAdd(hwSqr(Gear.dX), hwSqr(Gear.dY)), _0_25)
  const flat = isDirH
    ? hwGt(hwAbs(Gear.dY), hwMul(_1_9, hwAbs(Gear.dX)))
    : hwGt(hwAbs(Gear.dX), hwMul(_1_9, hwAbs(Gear.dY)))
  if (!isSubmersible && fast && flat) {
    isSkip = true
    skipOnWater(Gear, isDirH)
  } else if (isSubmersible) {
    if (Y > s.cWaterLine + cVisibleWater * 4) {
      DrownGear(Gear)
      return true
    }
    isImpact = submersibleImpact(Gear, dist2Water, isDirH)
  } else {
    isImpact = true
    result = true
    const r = drownNonSubmersible(Gear)
    if (r.exit) return true
  }
  if ((isImpact || isSkip) && splashVisible(Gear, dist2Water)) AddSplashForGear(Gear, isSkip)
  return result
}

// uGearsUtils.pas:652 is the gear shallow enough to show a splash?
function splashVisible(Gear: TGear, dist2Water: number): boolean {
  return !(
    dist2Water + Math.trunc(Gear.Radius / 2) < 0 ||
    Math.abs(dist2Water + Gear.Radius) >= Gear.Radius
  )
}

// uGearsUtils.pas:652 fast flat impact: mirror the speed and damp it
function skipOnWater(Gear: TGear, isDirH: boolean): void {
  if (isDirH) {
    Gear.dX = hw(!Gear.dX.isNegative, Gear.dX.Round, Gear.dX.Frac)
    Gear.X = hwAdd(Gear.X, Gear.dX)
  } else {
    Gear.dY = hw(!Gear.dY.isNegative, Gear.dY.Round, Gear.dY.Frac)
    Gear.Y = hwAdd(Gear.Y, Gear.dY)
  }
  Gear.dY = hwMul(Gear.dY, _0_87)
  Gear.dX = hwMul(Gear.dX, _0_87)
}

// uGearsUtils.pas:652 may the gear dive (itself or the current hog's ammo gear)?
function isGearSubmersible(Gear: TGear): boolean {
  const cur = vars.CurrentHedgehog
  return (
    (Gear === cur?.Gear &&
      vars.CurAmmoGear !== null &&
      (vars.CurAmmoGear.State & gstSubmersible) !== 0) ||
    (Gear.State & gstSubmersible) !== 0
  )
}

// uGearsUtils.pas:811 returns the gear, or null if FindPlace deleted it
export function ResurrectHedgehog(gear: TGear): TGear | null {
  const cur = vars.CurrentHedgehog
  HedgehogDamaged(gear, gear.LastDamage ?? cur, 0, true)
  const hh = gear.Hedgehog as THedgehog
  vars.AttackBar = 0
  gear.dX = _0
  gear.dY = _0
  gear.Damage = 0
  gear.Health = hh.InitialHealth
  hh.Effects[THogEffect.hePoisoned] = 0
  if (cur && (cur.Effects[THogEffect.heResurrectable] === 0 || hh.Team.Clan !== cur.Team.Clan))
    cur.Team.stats.AIKills++
  const tempTeam = hh.Team
  DeleteCI(gear)
  const g = FindPlace(gear, false, 0, landState.LAND_WIDTH, true)
  if (g !== null) {
    PlaySound(TSound.sndWarp)
    g.State = gstWait
  }
  RecountTeamHealth(tempTeam)
  return g
}

const landAt = (y: number, x: number): number =>
  landState.Land[y * landState.LAND_WIDTH + x] as number

// uGearsUtils.pas:863
export function CountLand(
  x: number,
  y: number,
  r: number,
  c: number,
  mask: number,
  antimask: number,
): number {
  let count = 0
  if ((y & landState.LAND_HEIGHT_MASK) !== 0) return 0
  for (let i = Math.max(x - r, 0); i <= Math.min(x + r, landState.LAND_WIDTH - 1); i++) {
    const v = landAt(y, i)
    if ((v & mask) !== 0 && (v & antimask) === 0) {
      count++
      if (count === c) return count
    }
  }
  return count
}

// uGearsUtils.pas:881
export function isSteadyPosition(
  x: number,
  y: number,
  r: number,
  c: number,
  mask: number,
): boolean {
  let cnt = 0
  if ((y & landState.LAND_HEIGHT_MASK) !== 0 || x - r < 0 || x + r >= landState.LAND_WIDTH)
    return false
  for (let i = r - c + 2; i <= r; i++) {
    if ((landAt(y, x - i) & mask) !== 0) cnt++
    if ((landAt(y, x + i) & mask) !== 0) cnt++
    if (cnt >= c) return true
  }
  return false
}

// uGearsUtils.pas:904
export function NoGearsToAvoid(mX: number, mY: number, rX: number, rY: number): boolean {
  const rx2 = rX * rX
  const ry2 = rY * rY
  for (let t = vars.GearsList; t !== null; t = t.NextGear) {
    if (t.Kind > TGearType.gtExplosives) continue
    const v = hwAdd(
      hwDivI(hwSqr(hwSub(int2hwFloat(mX), t.X)), rx2),
      hwDivI(hwSqr(hwSub(int2hwFloat(mY), t.Y)), ry2),
    )
    if (!hwGt(v, _1)) return false
  }
  return true
}

interface FindPlaceOpts {
  ignoreNearObjects: boolean
  ignoreOverlap: boolean
}

// uGearsUtils.pas:970 is the gap ending at y a valid spot for Gear?
function isGoodSpot(Gear: TGear, x: number, y: number, sy: number, o: FindPlaceOpts): boolean {
  const R = Gear.Radius
  if (!(y - sy > R * 2 && y < landState.cWaterLine)) return false
  if (Gear.Kind === TGearType.gtExplosives) {
    return (
      (o.ignoreNearObjects || NoGearsToAvoid(x, y - R, 60, 60)) &&
      (isSteadyPosition(x, y + 1, R - 1, 3, 0xff_ff) ||
        CountLand(x, y + 1, R - 1, R + 1, 0xff_ff, 0) > R)
    )
  }
  return (
    (o.ignoreNearObjects || NoGearsToAvoid(x, y - R, 110, 110)) &&
    (isSteadyPosition(x, y + 1, R - 1, 3, lfIce) ||
      CountLand(x, y + 1, R - 1, R + 1, 0xff_ff, lfIce) !== 0)
  )
}

// uGearsUtils.pas:951 step down to the next free row
function scanFree(x: number, y0: number, R: number, wl: number, o: FindPlaceOpts): number {
  let y = y0
  do y += 2
  while (!(y >= wl || CountLand(x, y, R - 1, 1, o.ignoreOverlap ? 0xff_00 : 0xff_ff, 0) === 0))
  return y
}

// uGearsUtils.pas:951 step down to the next land row
function scanLand(x: number, y0: number, R: number, wl: number, o: FindPlaceOpts): number {
  let y = y0
  do y++
  while (!(y >= wl || CountLand(x, y, R - 1, 1, o.ignoreOverlap ? 0xff_ff : lfLandMask, 0) !== 0))
  return y
}

// uGearsUtils.pas:951 candidate spots in one column
function columnSpots(
  Gear: TGear,
  x: number,
  withFall: boolean,
  o: FindPlaceOpts,
): { X: number; Y: number }[] {
  const ar: { X: number; Y: number }[] = []
  const wl = landState.cWaterLine
  const R = Gear.Radius
  let y = Math.min(1024, landState.topY) - (R << 1)
  while (y < wl) {
    y = scanFree(x, y, R, wl, o)
    const sy = y
    y = scanLand(x, y, R, wl, o)
    if (isGoodSpot(Gear, x, y, sy, o) && ar.length <= 1023) {
      ar.push({ X: x, Y: withFall ? sy + R : y - R })
    }
    y += 10
  }
  return ar
}

function findPlacePass(
  Gear: TGear,
  withFall: boolean,
  Left: number,
  Right: number,
  o: FindPlaceOpts,
): { X: number; Y: number }[] {
  let delta = Math.trunc(landState.LAND_WIDTH / 16)
  const ar2: { X: number; Y: number }[] = []
  do {
    const dir = GetRandom(2) === 0 ? -1 : 1
    let x = Math.max(Math.trunc(landState.LAND_WIDTH / 2048), GetRandom(delta))
    x = dir === 1 ? Left + x : Right - x
    do {
      const ar = columnSpots(Gear, x, withFall, o)
      if (ar.length > 0) ar2.push(ar[GetRandom(ar.length)] as { X: number; Y: number })
      x += delta * dir
    } while (!((dir === 1 && x > Right) || (dir === -1 && x < Left)))
    delta -= 60
  } while (!(ar2.length > 0 || delta < 70))
  return ar2
}

// uGearsUtils.pas:1036 last resort for hogs at game start: pick any spot and dig later (gsttmpFlag)
function forceHogSpot(Gear: TGear, Left: number, Right: number): boolean {
  if (vars.GameTicks !== 0 || Right - Left - 2 * cHHRadius <= 0) return false
  const s = landState
  for (let cnt = 1; cnt <= 1000; cnt++) {
    const x = Left + GetRandom(Right - Left - 2 * cHHRadius) + cHHRadius
    const y = s.topY + GetRandom(s.LAND_HEIGHT - s.topY - 64) + 48
    const r = Math.trunc(100 / Math.max(1, Math.trunc(cnt / 100)))
    if (NoGearsToAvoid(x, y, r, r)) {
      Gear.State |= gsttmpFlag
      Gear.X = int2hwFloat(x)
      Gear.Y = int2hwFloat(y)
      return true
    }
  }
  return false
}

// uGearsUtils.pas:926 returns the gear or null when it was deleted (Pascal var param)
export function FindPlace(
  Gear: TGear,
  withFall: boolean,
  Left: number,
  Right: number,
  skipProximity = false,
): TGear | null {
  const o: FindPlaceOpts = { ignoreNearObjects: false, ignoreOverlap: false }
  let lo = Left
  let hi = Right
  if (landState.WorldEdge !== TWorldEdge.weNone) {
    lo = Math.max(lo, landState.leftX + Gear.Radius)
    hi = Math.min(hi, landState.rightX - Gear.Radius)
  }
  let ar2: { X: number; Y: number }[]
  let tryAgain: boolean
  do {
    ar2 = findPlacePass(Gear, withFall, lo, hi, o)
    tryAgain = ar2.length === 0 && skipProximity && !o.ignoreOverlap
    if (o.ignoreNearObjects) o.ignoreOverlap = true
    o.ignoreNearObjects = true
  } while (tryAgain)
  if (ar2.length > 0) {
    const t = ar2[GetRandom(ar2.length)] as { X: number; Y: number }
    Gear.X = int2hwFloat(t.X)
    Gear.Y = int2hwFloat(t.Y)
    return Gear
  }
  if (Gear.Kind === TGearType.gtHedgehog && forceHogSpot(Gear, lo, hi)) return Gear
  if (Gear.Kind === TGearType.gtHedgehog && Gear.Hedgehog)
    Gear.Hedgehog.Effects[THogEffect.heResurrectable] = 0
  DeleteGear(Gear)
  return null
}

// elliptic proximity test of CheckGearNearImpl
function isNear(dX: hwFloat, dY: hwFloat, bound: hwFloat, rX: number, rY: number): boolean {
  return (
    hwGt(bound, hwAdd(hwAbs(dX), hwAbs(dY))) &&
    !hwGt(hwAdd(hwDivI(hwSqr(dX), rX), hwDivI(hwSqr(dY), rY)), _1)
  )
}

function isNearWrapped(
  X: hwFloat,
  Y: hwFloat,
  t: TGear,
  bound: hwFloat,
  rX: number,
  rY: number,
  width: hwFloat,
): boolean {
  const dX = hwSub(X, t.X)
  const dY = hwSub(Y, t.Y)
  if (isNear(dX, dY, bound, rX, rY)) return true
  if (landState.WorldEdge !== TWorldEdge.weWrap) return false
  return isNear(hwSub(dX, width), dY, bound, rX, rY) || isNear(hwAdd(dX, width), dY, bound, rX, rY)
}

// uGearsUtils.pas:1070 hedgehog branch: scan the hogs of living teams
function nearHog(
  X: hwFloat,
  Y: hwFloat,
  o: { bound: hwFloat; rx2: number; ry2: number; width: hwFloat; exclude: TGear | null },
): TGear | null {
  for (let j = 0; j < vars.TeamsCount; j++) {
    const team = vars.TeamsArray[j]
    if (!team || team.TeamHealth <= 0) continue
    for (let i = 0; i <= cMaxHHIndex; i++) {
      const g = team.Hedgehogs[i]?.Gear
      if (g && g !== o.exclude && isNearWrapped(X, Y, g, o.bound, o.rx2, o.ry2, o.width)) return g
    }
  }
  return null
}

// uGearsUtils.pas:1070
function CheckGearNearImpl(
  Kind: TGearType,
  X: hwFloat,
  Y: hwFloat,
  rX: number,
  rY: number,
  exclude: TGear | null,
): TGear | null {
  const bound = hwMul(_1_5, int2hwFloat(Math.max(rX, rY)))
  const rx2 = rX * rX
  const ry2 = rY * rY
  const width = int2hwFloat(landState.rightX - landState.leftX)
  if (Kind === TGearType.gtHedgehog) {
    return nearHog(X, Y, { bound, rx2, ry2, width, exclude })
  }
  for (let t = vars.GearsList; t !== null; t = t.NextGear) {
    if (t !== exclude && t.Kind === Kind && isNearWrapped(X, Y, t, bound, rx2, ry2, width)) return t
  }
  return null
}

// uGearsUtils.pas:1148 / 1153
export function CheckGearNear(Gear: TGear, Kind: TGearType, rX: number, rY: number): TGear | null {
  return CheckGearNearImpl(Kind, Gear.X, Gear.Y, rX, rY, Gear)
}

// uGearsUtils.pas:1148
export function CheckGearNearXY(
  Kind: TGearType,
  X: hwFloat,
  Y: hwFloat,
  rX: number,
  rY: number,
): TGear | null {
  return CheckGearNearImpl(Kind, X, Y, rX, rY, null)
}

// uGearsUtils.pas:1158
export function CheckCollision(Gear: TGear): void {
  if (
    TestCollisionXwithGear(Gear, hwSign(Gear.dX)) !== 0 ||
    TestCollisionYwithGear(Gear, hwSign(Gear.dY)) !== 0
  )
    Gear.State |= gstCollision
  else Gear.State &= ~gstCollision
}

// uGearsUtils.pas:1167
export function CheckCollisionWithLand(Gear: TGear): void {
  if (TestCollisionX(Gear, hwSign(Gear.dX)) !== 0 || TestCollisionY(Gear, hwSign(Gear.dY)) !== 0)
    Gear.State |= gstCollision
  else Gear.State &= ~gstCollision
}

const steps = [_1, _2, _3, _4, _5, _6]

// uGearsUtils.pas:1176 climb up to 6 px, step 1 px sideways, then fall up to 6 px
export function MakeHedgehogsStep(Gear: TGear): boolean {
  const dir = hwSign(Gear.dX)
  let lifted = 0
  while (
    lifted < 6 &&
    TestCollisionXwithGear(Gear, dir) !== 0 &&
    TestCollisionYwithGear(Gear, -1) === 0
  ) {
    Gear.Y = hwSub(Gear.Y, _1)
    lifted++
  }
  // Pascal nesting: at 6 px only an X collision undoes the lift; below 6 a blocked ceiling does
  if (lifted === 6) {
    if (TestCollisionXwithGear(Gear, dir) !== 0) Gear.Y = hwAdd(Gear.Y, _6)
  } else if (lifted > 0 && TestCollisionXwithGear(Gear, dir) !== 0) {
    Gear.Y = hwAdd(Gear.Y, steps[lifted - 1] as hwFloat)
  }
  let result = false
  if (TestCollisionXwithGear(Gear, dir) === 0) {
    Gear.X = hwAdd(Gear.X, SignAs(_1, Gear.dX))
    result = true
  }
  for (let fell = 0; fell < 6; fell++) {
    if (TestCollisionYwithGear(Gear, 1) !== 0) return result
    Gear.Y = hwAdd(Gear.Y, _1)
  }
  if (TestCollisionYwithGear(Gear, 1) === 0) {
    Gear.Y = hwSub(Gear.Y, _6)
    Gear.dY = _0
    Gear.State |= gstMoving
  }
  return result
}

// uGearsUtils.pas:1520
export function CountGears(Kind: TGearType): number {
  let count = 0
  for (let t = vars.GearsList; t !== null; t = t.NextGear) if (t.Kind === Kind) count++
  return count
}

// uGearsUtils.pas:1535
export function SetAllToActive(): void {
  vars.AllInactive = false
  for (let t = vars.GearsList; t !== null; t = t.NextGear) t.Active = true
}

// uGearsUtils.pas:1553
export function SetAllHHToActive(Ice = true): void {
  vars.AllInactive = false
  for (let t = vars.GearsList; t !== null; t = t.NextGear) {
    if (t.Kind === TGearType.gtHedgehog || t.Kind === TGearType.gtExplosives) {
      if (t.Kind === TGearType.gtHedgehog && Ice) CheckIce(t)
      t.Active = true
    }
  }
}

// uGearsHedgehog.pas:1530
export function CheckIce(Gear: TGear): void {
  if (
    (Gear.Message & (gmAllStoppable | gmLJump | gmHJump)) === 0 &&
    (Gear.State & (gstHHJumping | gstHHHJump | gstAttacking | gstAnimation)) === 0 &&
    (Gear.Hedgehog === null ||
      Gear.Hedgehog.Effects[THogEffect.heFrozen] === 0 ||
      Gear.Hedgehog.Effects[THogEffect.heFrozen] > 255) &&
    !Gear.dY.isNegative &&
    vars.TurnClockActive &&
    (TestCollisionYwithGear(Gear, 1) & lfIce) !== 0
  ) {
    const slope = CalcSlopeBelowGear(Gear)
    // QWordValue > 730144440: magnitude only
    if (slope.Round > 0 || slope.Frac > 730_144_440) {
      Gear.dX = hwAdd(Gear.dX, hwMul(hwMul(slope, vars.cGravity), _256))
      Gear.State |= gstMoving
    }
  }
}

// uGearsUtils.pas:1919
export function IsHogFacingLeft(Gear: TGear): boolean {
  const sign = Gear.dX.isNegative ? -1 : 1
  const cag = vars.CurAmmoGear
  if (cag !== null && cag.Kind === TGearType.gtParachute) return cag.Tag === -1
  if ((Gear.State & gstHHHJump) !== 0 && Gear.Hedgehog?.Effects[THogEffect.heArtillery] === 0)
    return sign > 0
  return sign < 0
}

// uUtils.pas:628
export function CalcWorldWrap(X: number, radius: number): number {
  const s = landState
  if (s.WorldEdge === TWorldEdge.weWrap) {
    if (X < s.leftX) return X + (s.rightX - s.leftX)
    if (X > s.rightX) return X - (s.rightX - s.leftX)
  } else if (s.WorldEdge === TWorldEdge.weBounce) {
    if (X + radius < s.leftX) return s.leftX + radius
    if (X - radius > s.rightX) return s.rightX - radius
  }
  return X
}

// uGearsUtils.pas:1793
export function WorldWrap(Gear: TGear): boolean {
  const s = landState
  if (s.WorldEdge === TWorldEdge.weNone) return false
  const x = hwRound(Gear.X)
  if (x >= s.leftX && x <= s.rightX) return false
  if (s.WorldEdge === TWorldEdge.weWrap) {
    const w = int2hwFloat(s.rightX - s.leftX)
    Gear.X = x < s.leftX ? hwAdd(Gear.X, w) : hwSub(Gear.X, w)
    vars.LeftImpactTimer = 150
    vars.RightImpactTimer = 150
    return true
  }
  if (s.WorldEdge !== TWorldEdge.weBounce) return true
  return bounceEdge(Gear)
}

// uGearsUtils.pas:HomingWrap: aim at the nearest clone of the target across the wrap edge
export function HomingWrap(Gear: TGear): boolean {
  const s = landState
  if (s.WorldEdge !== TWorldEdge.weWrap) return false
  const w = s.rightX - s.leftX
  const dist = (tx: number): hwFloat => hwAbs(hwSub(Gear.X, int2hwFloat(tx)))
  const center = dist(Gear.Target.X)
  const right = dist(Gear.Target.X + w)
  const left = dist(Gear.Target.X - w)
  if (hwLt(left, right) && hwLt(left, center)) {
    Gear.Target.X -= w
    return true
  }
  if (hwLt(right, left) && hwLt(right, center)) {
    Gear.Target.X += w
    return true
  }
  return false
}

// uGearsUtils.pas:1812 bounce off the left or right edge
function bounceSide(Gear: TGear, left: boolean): void {
  const s = landState
  if (left) {
    vars.LeftImpactTimer = 333
    if ((Gear.State & gstInBounceEdge) === 0) Gear.X = int2hwFloat(s.leftX + Gear.Radius)
  } else {
    vars.RightImpactTimer = 333
    if ((Gear.State & gstInBounceEdge) === 0) Gear.X = int2hwFloat(s.rightX - Gear.Radius)
  }
  Gear.dX = hw(!left, Gear.dX.Round, Gear.dX.Frac)
}

// uGearsUtils.pas:1812 weBounce part of WorldWrap
function bounceEdge(Gear: TGear): boolean {
  const s = landState
  const x = hwRound(Gear.X)
  const isHog = Gear.Kind === TGearType.gtHedgehog
  const moving = !isZero(Gear.dX)
  let bounced = false
  if (x - Gear.Radius < s.leftX && ((hwSign(Gear.dX) === -1 && moving) || isHog)) {
    bounceSide(Gear, true)
    bounced = true
  } else if (x + Gear.Radius > s.rightX && ((hwSign(Gear.dX) === 1 && moving) || isHog)) {
    bounceSide(Gear, false)
    bounced = true
  }
  const nx = hwRound(Gear.X)
  if (
    (Gear.State & gstInBounceEdge) !== 0 &&
    nx - Gear.Radius >= s.leftX &&
    nx + Gear.Radius <= s.rightX
  )
    Gear.State &= ~gstInBounceEdge
  if (bounced && hwGt(hwAbs(Gear.dX), _0_001)) AddBounceEffectForGear(Gear)
  return bounced
}

// uGearsUtils.pas:1894 (bounce image is visual, only the sound is kept)
export function AddBounceEffectForGear(_Gear: TGear): void {
  PlaySound(TSound.sndMelonImpact)
}

const dodgeKinds = new Set<TGearType>([TGearType.gtRope, TGearType.gtJetpack, TGearType.gtBirdy])
const hitOrderKinds = new Set<TGearType>([
  TGearType.gtDEagleShot,
  TGearType.gtSniperRifleShot,
  TGearType.gtMinigunBullet,
  TGearType.gtFirePunch,
  TGearType.gtKamikaze,
  TGearType.gtWhip,
  TGearType.gtShover,
])
const gunBulletKinds = new Set<TGearType>([
  TGearType.gtDEagleShot,
  TGearType.gtSniperRifleShot,
  TGearType.gtMinigunBullet,
])
const shoveKinds = new Set<TGearType>([
  TGearType.gtHedgehog,
  TGearType.gtMine,
  TGearType.gtAirMine,
  TGearType.gtSMine,
  TGearType.gtKnife,
  TGearType.gtTarget,
  TGearType.gtCase,
  TGearType.gtExplosives,
])

// uGearsUtils.pas:1359 hogs on rope/jetpack/birdy left the collision index but still get hit
function addDodgingHog(Ammo: TGear, t: TGearArray): void {
  const cag = vars.CurAmmoGear
  const hg = vars.CurrentHedgehog?.Gear
  if (cag === null || !dodgeKinds.has(cag.Kind) || hg?.CollisionIndex !== -1) return
  const dx = hwRound(Ammo.X) - hwRound(hg.X)
  const dy = hwRound(Ammo.Y) - hwRound(hg.Y)
  const r = cHHRadius + Ammo.Radius
  if (dx * dx + dy * dy <= r * r) {
    t.ar[t.Count] = hg
    t.Count++
  }
}

// uGearsUtils.pas:1404 damage part of one shoved gear
function shoveDamage(Ammo: TGear, Gear: TGear, tmpDmg: number): void {
  // shortcut: knife hit stars (vgtStraightShot) are visual only, add with the knife (Phase 8)
  if (Gear.Kind !== TGearType.gtHedgehog || !invulnerable(Gear)) {
    ApplyDamage(Gear, Ammo.Hedgehog, tmpDmg, TDamageSource.dsShove)
    if (Gear.Kind === TGearType.gtAirMine) {
      Gear.Tag = 1
      Gear.FlightTime = 5000
    }
  } else {
    Gear.State |= gstWinner
  }
  if (Gear.Kind === TGearType.gtExplosives && Ammo.Kind === TGearType.gtBlowTorch) {
    const ag = Ammo.Hedgehog?.Gear
    if (ag) ag.State &= ~gstNotKickable
    ApplyDamage(Gear, Ammo.Hedgehog, tmpDmg * 100, TDamageSource.dsExplosion)
  }
}

// uGearsUtils.pas:1477 move the gear upwards a bit to throw it over tiny obstacles at start
function liftOverObstacle(Gear: TGear): void {
  const dir = hwSign(Gear.dX)
  if (TestCollisionXwithGear(Gear, dir) === 0) return
  for (let shift = -3; shift <= -1; shift++) {
    if (
      TestCollisionXwithXYShift(Gear, _0, shift, dir) === 0 &&
      TestCollisionYwithGear(Gear, -1) === 0
    )
      Gear.Y = hwSub(Gear.Y, _1)
  }
}

// uGearsUtils.pas:1457 kick part of one shoved gear
function shoveKick(Ammo: TGear, Gear: TGear, Power: number): void {
  const hh = Gear.Hedgehog
  if (
    Gear.Kind === TGearType.gtHedgehog &&
    (hh?.King || (hh?.Effects[THogEffect.heFrozen] ?? 0) > 0)
  ) {
    Gear.dX = hwMul(hwMulI(Ammo.dX, Power), _0_005)
    Gear.dY = hwMul(hwMulI(Ammo.dY, Power), _0_005)
  } else if (
    (Ammo.Kind !== TGearType.gtFlame || Gear.Kind === TGearType.gtHedgehog) &&
    Power !== 0
  ) {
    Gear.dX = hwMul(hwMulI(Ammo.dX, Power), _0_01)
    Gear.dY = hwMul(hwMulI(Ammo.dY, Power), _0_01)
  }
  if (isZero(Gear.dX) && isZero(Gear.dY)) return
  Gear.Active = true
  DeleteCI(Gear)
  Gear.State |= gstMoving
  if (Gear.Kind === TGearType.gtKnife) Gear.State &= ~gstCollision
  liftOverObstacle(Gear)
}

// uUtils.pas DxDy2Angle(dY, dX) in degrees (real, render-only angle)
export const DxDy2Angle = (dY: hwFloat, dX: hwFloat): number =>
  (Math.atan2(hwFloat2Float(dY), hwFloat2Float(dX)) * 180) / Math.PI

// uGearsUtils.pas:1407 spark where a gun bullet hit a gear
function addBulletHit(Ammo: TGear, spot: { x: number; y: number }): void {
  if (!gunBulletKinds.has(Ammo.Kind)) return
  const vg = AddVisualGear(spot.x, spot.y, TVisualGearType.vgtBulletHit)
  if (vg) vg.Angle = DxDy2Angle(hwNeg(Ammo.dX), Ammo.dY)
}

// uGearsUtils.pas:1380 one collided gear; true = Ammo stops (drill)
function shoveGear(
  Ammo: TGear,
  Gear: TGear,
  dp: { Damage: number; Power: number },
  spot: { x: number; y: number },
): boolean {
  const hh = Gear.Hedgehog
  if (
    (Ammo.Kind === TGearType.gtFlame || Ammo.Kind === TGearType.gtBlowTorch) &&
    Gear.Kind === TGearType.gtHedgehog &&
    hh !== null &&
    hh.Effects[THogEffect.heFrozen] > 255
  )
    hh.Effects[THogEffect.heFrozen] = Math.max(255, hh.Effects[THogEffect.heFrozen] - 10_000)
  const tmpDmg = ModifyDamage(dp.Damage, Gear)
  if ((Gear.State & gstNoDamage) !== 0) return false
  if (
    Gear.Kind === TGearType.gtHedgehog &&
    (Ammo.State & gsttmpFlag) !== 0 &&
    Ammo.Kind === TGearType.gtShover
  )
    Gear.FlightTime = 1
  if (!shoveKinds.has(Gear.Kind)) return false
  if (
    (Ammo.Kind === TGearType.gtFirePunch || Ammo.Kind === TGearType.gtKamikaze) &&
    Gear.Kind !== TGearType.gtSMine
  )
    PlaySound(TSound.sndFirePunchHit)
  addBulletHit(Ammo, spot)
  if (Ammo.Kind === TGearType.gtDrill) {
    Ammo.Timer = 0
    return true
  }
  shoveDamage(Ammo, Gear, tmpDmg)
  shoveKick(Ammo, Gear, dp.Power)
  if (Ammo.Kind !== TGearType.gtFlame || (Ammo.State & gsttmpFlag) === 0) vars.FollowGear = Gear
  return false
}

// uGearsUtils.pas:1352 (the trailing `if i <> 0 then SetAllToActive` is unreachable: i = 0 after the loop)
function AmmoShoveImpl(Ammo: TGear, Damage: number, Power: number, t: TGearArray): void {
  addDodgingHog(Ammo, t)
  let i = t.Count
  if (Ammo.Kind === TGearType.gtFlame && i > 0) Ammo.Health = 0
  while (i > 0) {
    i--
    const Gear = t.ar[i] as TGear
    if (hitOrderKinds.has(Ammo.Kind) && (Ammo.Data === Gear || !UpdateHitOrder(Gear, Ammo.WDTimer)))
      continue
    if (shoveGear(Ammo, Gear, { Damage, Power }, { x: t.cX[i] as number, y: t.cY[i] as number }))
      return
  }
}

// uGearsUtils.pas:1531 shove everything along the segment (o -> t)
export function AmmoShoveLine(
  Ammo: TGear,
  Damage: number,
  Power: number,
  seg: { oX: hwFloat; oY: hwFloat; tX: hwFloat; tY: hwFloat },
): void {
  AmmoShoveImpl(
    Ammo,
    Damage,
    Power,
    CheckAllGearsLineCollision(Ammo, seg.oX, seg.oY, seg.tX, seg.tY),
  )
}

// uGearsUtils.pas:1514
export function AmmoShoveCache(Ammo: TGear, Damage: number, Power: number): void {
  AmmoShoveImpl(Ammo, Damage, Power, CheckCacheCollision(Ammo))
}

// uGearsUtils.pas:1508
export function AmmoShove(Ammo: TGear, Damage: number, Power: number): void {
  AmmoShoveImpl(Ammo, Damage, Power, CheckGearsCollision(Ammo))
}

// uGearsUtils.pas:1571 gears of Kind within r of (X, Y), also across the wrapped world edge
export function GearsNear(X: hwFloat, Y: hwFloat, Kind: TGearType, r: number): TGear[] {
  const lim = int2hwFloat(r * r)
  const width = int2hwFloat(landState.rightX - landState.leftX)
  const sq = (a: hwFloat, b: hwFloat) => hwMul(hwSub(a, b), hwSub(a, b))
  const wrap = landState.WorldEdge === TWorldEdge.weWrap
  const res: TGear[] = []
  for (let t = vars.GearsList; t !== null; t = t.NextGear) {
    if (t.Kind !== Kind) continue
    const yc = sq(Y, t.Y)
    if (
      hwLt(hwAdd(sq(X, t.X), yc), lim) ||
      (wrap &&
        (hwLt(hwAdd(sq(hwSub(X, width), t.X), yc), lim) ||
          hwLt(hwAdd(sq(hwAdd(X, width), t.X), yc), lim)))
    ) {
      res.push(t)
    }
  }
  return res
}

// Port of uAIMisc.pas: AI targets/bonuses, sim-only land collision tests, explosion/shove rating,
// walk simulation (HHGo/HHJump). Pascal `real` stays JS float; hwFloat only where Pascal uses it.
// Unsynced: Pascal `random` → visualRandom, never GetRandom.
import {
  CheckCoordInWater,
  TestCollisionXwithGear,
  TestCollisionXwithXYShift,
  TestCollisionYwithGear,
} from "../collisions.ts"
import {
  aihDoesntMatter,
  cHHRadius,
  cHHStepTicks,
  cShotgunRadius,
  gfSolidLand,
  gmLeft,
  gstAttacking,
  gstDrowning,
  gstFrozen,
  gstHHDeath,
  gstHHJumping,
  gstMoving,
  gsttmpFlag,
  gstWait,
  lfAllObjMask,
  lfIndestructible,
  lfNotCurHogCrate,
  lfObjMask,
} from "../consts.ts"
import { visualRandom } from "../events.ts"
import {
  hwAbs,
  hwAdd,
  hwFloat2Float,
  hwGt,
  hwLt,
  hwNeg,
  hwRound,
  hwSign,
  hwSub,
  int2hwFloat,
  SignAs,
} from "../fixed.ts"
import { _0, _0_1, _0_2, _0_4, _0_02, _0_15, _0_25, _1, cLittle } from "../fixedConsts.ts"
import type { TGear } from "../gears/gear.ts"
import { MakeHedgehogsStep } from "../gears/utils.ts"
import { landState } from "../land/land.ts"
import { TGearType, TWorldEdge } from "../types.ts"
import { vars } from "../variables.ts"

export const MAXBONUS = 1024
export const afTrackFall = 0x01
export const afErasesLand = 0x02
export const afSetSkip = 0x04
export const BadTurn = Math.trunc(-2_147_483_648 / 4)
export const KillScore = 200

// uAIMisc.pas:33
export interface TTarget {
  Point: { X: number; Y: number }
  Score: number
  Radius: number
  State: number
  Density: number
  skip: boolean
  matters: boolean
  dead: boolean
  Kind: TGearType
}
export interface TBonus {
  X: number
  Y: number
  Radius: number
  Score: number
}
export const TJumpType = {
  jmpNone: 0,
  jmpHJump: 1,
  jmpLJump: 2,
} as const
export type TJumpType = (typeof TJumpType)[keyof typeof TJumpType]
export interface TGoInfo {
  Ticks: number
  FallPix: number
  JumpType: TJumpType
}

const newTarget = (): TTarget => ({
  Point: { X: 0, Y: 0 },
  Score: 0,
  Radius: 0,
  State: 0,
  Density: 0,
  skip: false,
  matters: false,
  dead: false,
  Kind: TGearType.gtHedgehog as TGearType,
})

// unit globals (+1 target slot: RateExplosion adds the thinking hog at ar[Count])
export const aiMisc = {
  ThinkingHH: null as TGear | null,
  Targets: { Count: 0, ar: Array.from({ length: 257 }, newTarget), reset: false },
  bonuses: { activity: false, Count: 0, ar: [] as TBonus[] },
  walkbonuses: { Count: 0, ar: [] as TBonus[] },
  friendlyfactor: 300,
  dmgMod: 1.0,
  KnownExplosion: { X: 0, Y: 0, Radius: 0 },
}

// Pascal System.random (unsynced): random(0) = 0
export const random = (n: number): number => (n > 0 ? visualRandom(n) : 0)

const div = (a: number, b: number): number => Math.trunc(a / b)
const sqr = (a: number): number => a * a
// FPC round(): half to even
export function round(v: number): number {
  const r = Math.round(v)
  return r - v === 0.5 && r % 2 !== 0 ? r - 1 : r
}
const landAt = (x: number, y: number): number =>
  landState.Land[y * landState.LAND_WIDTH + x] as number

// uAIMisc.pas:114
export function ResetTargets(): void {
  const t = aiMisc.Targets
  if (t.reset) for (let i = 0; i <= t.Count; i++) (t.ar[i] as TTarget).dead = false
  t.reset = false
}

function isTargetGear(g: TGear): boolean {
  switch (g.Kind) {
    case TGearType.gtHedgehog:
      return g !== aiMisc.ThinkingHH && g.Health > g.Damage && !g.Hedgehog?.Team.hasGone
    case TGearType.gtExplosives:
      return g.Health > g.Damage
    case TGearType.gtMine:
      return g.Health === 0 && g.Damage < 35
    default:
      return false
  }
}

// uAIMisc.pas:122
export function FillTargets(): void {
  const T = aiMisc.Targets
  T.Count = 0
  T.reset = false
  let f = 0
  let e = 0
  for (let g = vars.GearsList; g !== null; g = g.NextGear) {
    if (!isTargetGear(g) || T.Count >= 256) continue
    const t = T.ar[T.Count] as TTarget
    t.skip = false
    t.dead = false
    t.Kind = g.Kind
    t.Radius = g.Radius
    t.Density = hwFloat2Float(g.Density) / 3
    t.State = g.State
    t.matters = (g.AIHints & aihDoesntMatter) === 0
    t.Point.X = hwRound(g.X)
    t.Point.Y = hwRound(g.Y)
    if (g.Kind === TGearType.gtHedgehog) {
      if (g.Hedgehog?.Team.Clan === vars.CurrentTeam?.Clan) {
        t.Score = g.Damage - g.Health
        f++
      } else {
        t.Score = g.Health - g.Damage
        e++
      }
    } else if (g.Kind === TGearType.gtExplosives) t.Score = g.Health - g.Damage
    else t.Score = Math.max(0, 35 - g.Damage)
    T.Count++
  }
  aiMisc.friendlyfactor =
    e > f ? 300 + (e - f) * 30 : Math.max(30, 300 - div(f * 80, Math.max(1, e)))
}

// uAIMisc.pas:185
export function AddBonus(X: number, Y: number, Radius: number, Score: number): void {
  const b = aiMisc.bonuses
  if (b.Count < MAXBONUS) b.ar[b.Count++] = { X, Y, Radius, Score }
}

// uAIMisc.pas:197
function AddWalkBonus(X: number, Y: number, Radius: number, Score: number): void {
  const b = aiMisc.walkbonuses
  if (b.Count < div(MAXBONUS, 8)) b.ar[b.Count++] = { X, Y, Radius, Score }
}

const activityKinds = new Set<TGearType>([
  TGearType.gtGrenade,
  TGearType.gtClusterBomb,
  TGearType.gtGasBomb,
  TGearType.gtShell,
  TGearType.gtAirAttack,
  TGearType.gtMortar,
  TGearType.gtWatermelon,
  TGearType.gtDrill,
  TGearType.gtAirBomb,
  TGearType.gtCluster,
  TGearType.gtMelonPiece,
  TGearType.gtBee,
  TGearType.gtMolotov,
])

const at = (g: TGear, r: number, s: number): void => AddBonus(hwRound(g.X), hwRound(g.Y), r, s)

// uAIMisc.pas:241 avoid mines unless they are very likely to be duds, or about to blow
function mineBonus(g: TGear, isAfterAttack: boolean): void {
  if ((g.State & gstMoving) !== 0) aiMisc.bonuses.activity = true
  const attacking = (g.State & gstAttacking) !== 0
  if (
    (!attacking && (vars.cMineDudPercent < 90 || ((g.State & gstWait) !== 0 && g.Health !== 0))) ||
    (isAfterAttack && g.Health === 0 && g.Damage > 30)
  )
    at(g, 50, -50)
  else if (attacking) at(g, 100, -50) // mine is on
}

// uAIMisc.pas:272
function hogBonus(g: TGear, isAfterAttack: boolean): void {
  const me = aiMisc.ThinkingHH as TGear
  if (
    me !== g &&
    ((g.State & (gstMoving | gstDrowning | gstHHDeath)) !== 0 ||
      g.Health === 0 ||
      g.Damage >= g.Health)
  )
    aiMisc.bonuses.activity = true
  if (g.Damage >= g.Health) at(g, 60, -25)
  else if (
    isAfterAttack &&
    me.Hedgehog !== g.Hedgehog &&
    hwLt(hwAdd(hwAbs(g.dX), hwAbs(g.dY)), _0_1)
  ) {
    if (vars.ClansCount > 2 || me.Hedgehog?.Team.Clan === g.Hedgehog?.Team.Clan)
      at(g, 150, -3) // hedgehog-friend
    else at(g, 100, 3)
  }
}

type BonusFn = (g: TGear, isAfterAttack: boolean) => void
const bonusOf: Partial<Record<TGearType, BonusFn>> = {
  [TGearType.gtCase]: (g) => {
    if ((g.AIHints & aihDoesntMatter) === 0) AddBonus(hwRound(g.X), hwRound(g.Y) + 3, 37, 25)
  },
  [TGearType.gtFlame]: (g) => {
    if ((g.State & gsttmpFlag) !== 0) at(g, 20, -50)
  },
  [TGearType.gtMine]: mineBonus,
  [TGearType.gtAirMine]: (g) => {
    if ((g.State & gstFrozen) === 0) at(g, g.Angle + 5, -30)
  },
  [TGearType.gtExplosives]: (g, after) => {
    if (after) at(g, 75, -60 + g.Health)
  },
  [TGearType.gtSMine]: (g) => {
    if ((g.State & (gstMoving | gstAttacking)) !== 0) aiMisc.bonuses.activity = true
    at(g, 50, -30)
  },
  [TGearType.gtDynamite]: (g) => {
    aiMisc.bonuses.activity = true
    at(g, 150, -75)
  },
  [TGearType.gtHedgehog]: hogBonus,
}

// uAIMisc.pas:209
export function FillBonuses(isAfterAttack: boolean): void {
  const b = aiMisc.bonuses
  b.Count = 0
  b.activity = false
  for (let g = vars.GearsList; g !== null; g = g.NextGear) {
    if (activityKinds.has(g.Kind)) b.activity = true
    else bonusOf[g.Kind]?.(g, isAfterAttack)
  }
  if (!isAfterAttack) return
  const k = aiMisc.KnownExplosion
  if (k.Radius > 0) AddBonus(k.X, k.Y, k.Radius + 10, -k.Radius)
  const w = aiMisc.walkbonuses
  for (let i = 0; i < w.Count; i++) {
    const wb = w.ar[i] as TBonus
    AddBonus(wb.X, wb.Y, wb.Radius, wb.Score)
  }
  w.Count = 0
}

// uAIMisc.pas:309
export function AwareOfExplosion(x: number, y: number, r: number): void {
  aiMisc.KnownExplosion.X = x
  aiMisc.KnownExplosion.Y = y
  aiMisc.KnownExplosion.Radius = r
}

// uAIMisc.pas:316
export function RatePlace(Gear: TGear): number {
  const gX = hwFloat2Float(Gear.X)
  const gY = hwFloat2Float(Gear.Y)
  let rate = 0
  const b = aiMisc.bonuses
  for (let i = 0; i < b.Count; i++) {
    const { X, Y, Radius, Score } = b.ar[i] as TBonus
    let r = Radius
    if (Math.abs(gX - X) + Math.abs(gY - Y) < Radius)
      r = Math.trunc(Math.sqrt(sqr(gX - X) + sqr(gY - Y)))
    if (r < 20) rate += Score * Radius
    else if (r < Radius) rate += Score * (Radius - r)
  }
  return rate
}

// uAIMisc.pas:338
export function CheckWrap(x: number): number {
  const { WorldEdge, leftX, rightX } = landState
  if (WorldEdge === TWorldEdge.weWrap) {
    if (x < leftX) return x + (rightX - leftX)
    if (x > rightX) return x - (rightX - leftX)
  }
  return x
}

// uAIMisc.pas:348
function CheckBounds(x: number, y: number, r: number): boolean {
  const { LAND_WIDTH_MASK: wm, LAND_HEIGHT_MASK: hm } = landState
  return (
    ((x - r) & wm) === 0 && ((x + r) & wm) === 0 && ((y - r) & hm) === 0 && ((y + r) & hm) === 0
  )
}

// uAIMisc.pas:371 (Pascal quirk kept: corner (x-r, y-r) tested twice, (x+r, y-r) never)
export function TestCollExcludingObjects(x: number, y: number, r: number): boolean {
  if (!CheckBounds(x, y, r)) return false
  return (
    landAt(x - r, y - r) > lfAllObjMask ||
    landAt(x - r, y + r) > lfAllObjMask ||
    landAt(x + r, y + r) > lfAllObjMask
  )
}

// uAIMisc.pas:385 (Pascal quirk kept: corner (x-r, y+r) tested twice, (x+r, y-r) never)
export function TestColl(x: number, y: number, r: number): boolean {
  if (!CheckBounds(x, y, r)) return false
  return (
    (landAt(x - r, y - r) & lfNotCurHogCrate) !== 0 ||
    (landAt(x - r, y + r) & lfNotCurHogCrate) !== 0 ||
    (landAt(x + r, y + r) & lfNotCurHogCrate) !== 0
  )
}

// Flight `until` test, hoisted per flight (Land, masks, Me fixed while a projectile is simulated):
// current hog → TestColl, else uAIMisc.pas:402 TestCollExcludingMe(Me.Hedgehog.Gear) with
// :357 TestCollWithEverything inlined. Call beginFlight(Me) first.
interface FlightColl {
  land: Uint16Array
  w: number
  wm: number
  hm: number
  cur: boolean
  meX: number
  meY: number
}
const flight: FlightColl = {
  land: new Uint16Array(0),
  w: 0,
  wm: 0,
  hm: 0,
  cur: false,
  meX: 0,
  meY: 0,
}

export function beginFlight(Me: TGear): void {
  flight.land = landState.Land
  flight.w = landState.LAND_WIDTH
  flight.wm = landState.LAND_WIDTH_MASK
  flight.hm = landState.LAND_HEIGHT_MASK
  flight.cur = Me === vars.CurrentHedgehog?.Gear
  if (!flight.cur) {
    const hog = Me.Hedgehog?.Gear as TGear
    flight.meX = hwRound(hog.X)
    flight.meY = hwRound(hog.Y)
  }
}

export function flightHit(x: number, y: number, r: number): boolean {
  const { land, w, wm, hm } = flight
  // CheckBounds; passing it also puts (x, y) inside Land
  if ((((x - r) | (x + r)) & wm) !== 0 || (((y - r) | (y + r)) & hm) !== 0) return false
  const top = (y - r) * w
  const bottom = (y + r) * w
  const lb = land[bottom + x - r] as number
  const rb = land[bottom + x + r] as number
  const lt = land[top + x - r] as number
  if (flight.cur) return ((lt | lb | rb) & lfNotCurHogCrate) !== 0
  const dx = x - flight.meX
  const dy = y - flight.meY
  // still inside the hog: skip radius test
  if (dx * dx + dy * dy < 256 && ((land[y * w + x] as number) & lfObjMask) === 0) return false
  // per-cell `!== 0` (not OR-ed): a NaN coordinate reads undefined, which counts as a hit
  return lt !== 0 || lb !== 0 || rb !== 0 || land[top + x + r] !== 0
}

// TraceFall / TraceShoveFall differ only in these constants
interface FallKind {
  hogBase: number
  mineMin: number
  factor: number
}
const traceFallK: FallKind = { hogBase: 1, mineMin: 0.35, factor: 25 }
const shoveFallK: FallKind = { hogBase: 0, mineMin: 0.4, factor: 50 }

interface FallVec {
  dX: number
  dY: number
  odX: number
  odY: number
}

const explosivesKicked = (odX: number, odY: number): boolean =>
  Math.abs(odX) > 0.15 || (Math.abs(odY) > 0.15 && Math.abs(odX) > 0.02)

// uAIMisc.pas:436 damage of a target landing after a fall/shove
function landingDmg(t: TTarget, v: FallVec, k: FallKind): number {
  if (t.Kind === TGearType.gtHedgehog && v.dY > 0.4)
    return k.hogBase + Math.trunc((v.dY - 0.4) * 70)
  const dxdy = Math.abs(v.dX) + Math.abs(v.dY)
  const tmp = (t.State & gsttmpFlag) !== 0
  const expl = t.Kind === TGearType.gtExplosives
  if (
    (t.Kind === TGearType.gtMine && dxdy > k.mineMin) ||
    (expl && ((tmp && dxdy > k.mineMin) || (!tmp && explosivesKicked(v.odX, v.odY) && dxdy > 0.35)))
  )
    return Math.trunc(dxdy * k.factor)
  // Pascal precedence: `not (a) or (b and c)`
  if (
    expl &&
    (Math.abs(v.odX) <= 0.15 || (Math.abs(v.odY) > 0.15 && Math.abs(v.odX) > 0.02)) &&
    v.dY > 0.2
  )
    return Math.trunc(v.dY * 70)
  return 0
}

interface Pt {
  x: number
  y: number
}

// uAIMisc.pas:418 (p = Pascal var x, y)
function TraceFall(e: Pt, p: Pt, v: FallVec, r: number, t: TTarget): number {
  let skipLandCheck = true
  const rCorner = r * 0.75
  while (true) {
    p.x = CheckWrap(p.x) + v.dX
    p.y += v.dY
    v.dY += vars.cGravityf
    const ax = Math.abs(e.x - p.x)
    const ay = Math.abs(e.y - p.y)
    skipLandCheck &&= r !== 0 && ax + ay < r && (ax < rCorner || ay < rCorner)
    if (!skipLandCheck && TestCollExcludingObjects(Math.trunc(p.x), Math.trunc(p.y), t.Radius))
      return landingDmg(t, v, traceFallK)
    if (CheckCoordInWater(round(p.x), round(p.y))) return -1
  }
}

// uAIMisc.pas:468
function TraceShoveFall(p: Pt, v: FallVec, t: TTarget): number {
  while (true) {
    p.x = CheckWrap(p.x) + v.dX
    p.y += v.dY
    v.dY += vars.cGravityf
    if (TestCollExcludingObjects(Math.trunc(p.x), Math.trunc(p.y), t.Radius))
      return landingDmg(t, v, shoveFallK)
    // -1 for drowning so it can be considered in the Rate routine
    if (CheckCoordInWater(round(p.x), round(p.y))) return -1
  }
}

const vec = (dX: number, dY: number): FallVec => ({ dX, dY, odX: dX, odY: dY })

// uAIMisc.pas:582 explosives at rest that a weak kick will not move horizontally
const explosivesStill = (t: TTarget, dX: number, dY: number, strict: boolean): boolean =>
  t.Kind === TGearType.gtExplosives &&
  (t.State & gsttmpFlag) === 0 &&
  (((strict ? Math.abs(dY) >= 0.15 : Math.abs(dY) > 0.15) && Math.abs(dX) < 0.02) ||
    (Math.abs(dY) < 0.15 && Math.abs(dX) < 0.15))

// uAIMisc.pas:590 fall from (x, y) explosion: indestructible floor below keeps the land
function explosionFallDmg(c: Pt, p: Pt, v: FallVec, erasure: number, t: TTarget): number {
  const x = c.x
  const yb = c.y + cHHRadius + 2
  const solid =
    (x & landState.LAND_WIDTH_MASK) === 0 &&
    (yb & landState.LAND_HEIGHT_MASK) === 0 &&
    (landAt(x, yb) & lfIndestructible) !== 0
  return Math.trunc(TraceFall(c, p, v, solid ? 0 : erasure, t) * aiMisc.dmgMod)
}

// add our virtual position (uAIMisc.pas:543)
function addVirtualMe(Me: TGear): void {
  const t = aiMisc.Targets.ar[aiMisc.Targets.Count] as TTarget
  t.Point.X = hwRound(Me.X)
  t.Point.Y = hwRound(Me.Y)
  t.skip = false
  t.matters = true
  t.Kind = TGearType.gtHedgehog
  t.Density = 1
  t.Radius = cHHRadius
  t.Score = -(aiMisc.ThinkingHH as TGear).Health
}

// how a hit is scored: RealRateExplosion scales every hit by 1024, RateShove/RateShotgun at the end
interface HitRule {
  Me: TGear
  scale: number // 1024 (explosion) or 1
  subFlags: number // flags of the follow-up explosion of a killed hog
  objFlags: number // flags of the follow-up explosion of a killed barrel/mine
  subDiv: number // subrate divisor (1 or 1024)
  killNear: boolean // killed hog considered for a follow-up explosion (dX < 0.035)
  bonus: boolean // explosion: tiny bonus for more damage than needed to kill
}

// uAIMisc.pas:595 rate change of a hit hog (hit = damage or shove power)
function rateHogHit(t: TTarget, p: Pt, hit: number, fallDmg: number, h: HitRule): number {
  const ff = aiMisc.friendlyfactor
  if (fallDmg < 0) {
    // drowning: score healthier hogs higher, punish drowning bigger friendly hogs more
    return t.Score > 0
      ? (KillScore + div(t.Score, 10)) * h.scale
      : -(div(KillScore * ff, 100) - div(t.Score, 10)) * h.scale
  }
  if (hit + fallDmg >= Math.abs(t.Score)) {
    t.dead = true
    aiMisc.Targets.reset = true
    let rate = 0
    if (h.killNear) {
      const sub = RealRateExplosion(h.Me, round(p.x), round(p.y), 61, h.subFlags)
      if (Math.abs(sub) > 2000) rate += div(sub, h.subDiv)
    }
    if (t.Score > 0) return rate + KillScore * h.scale + (h.bonus ? hit + fallDmg : 0)
    return rate - div(KillScore * ff, 100) * h.scale
  }
  return t.Score > 0 ? (hit + fallDmg) * h.scale : -div((hit + fallDmg) * ff, 100) * h.scale
}

// uAIMisc.pas:624 a killed barrel/mine explodes too
function rateObjectHit(t: TTarget, p: Pt, dmg: number, fallDmg: number, h: HitRule): number {
  if (!(fallDmg >= 0 && dmg + fallDmg >= t.Score)) return 0
  t.dead = true
  aiMisc.Targets.reset = true
  const r = t.Kind === TGearType.gtExplosives ? 151 : 101
  const sub = RealRateExplosion(h.Me, round(p.x), round(p.y), r, h.objFlags)
  return Math.abs(sub) > 2000 ? div(sub, h.subDiv) : 0
}

interface Expl {
  x: number
  y: number
  r: number
  Flags: number
  erasure: number
}

// uAIMisc.pas:566 one target of RealRateExplosion
function rateExplosionTarget(Me: TGear, t: TTarget, e: Expl): number {
  const dmgBase = e.r + div(t.Radius, 2)
  const px = t.Point.X - e.x
  const py = t.Point.Y - e.y
  let dmg = 0
  if (Math.abs(px) + Math.abs(py) < dmgBase)
    dmg = Math.trunc(
      aiMisc.dmgMod * Math.min(div(dmgBase - Math.trunc(Math.sqrt(sqr(px) + sqr(py))), 2), e.r),
    )
  if (dmg <= 0) return 0
  const p = { x: t.Point.X, y: t.Point.Y }
  let fallDmg = 0
  let dX = 0
  if ((e.Flags & afTrackFall) !== 0 && t.Score > 0 && dmg < t.Score) {
    dX = (0.005 * dmg + 0.01) / t.Density
    let dY = dX
    if (explosivesStill(t, dX, dY, true)) dX = 0
    if (p.x - e.x < 0) dX = -dX
    if (p.y - e.y < 0) dY = -dY
    fallDmg = explosionFallDmg(e, p, vec(dX, dY), e.erasure, t)
  }
  const tf = e.Flags & afTrackFall
  const h: HitRule = {
    Me,
    scale: 1024,
    subFlags: afErasesLand | tf,
    objFlags: afErasesLand | tf,
    subDiv: 1,
    killNear: dX < 0.035,
    bonus: true,
  }
  return t.Kind === TGearType.gtHedgehog
    ? rateHogHit(t, p, dmg, fallDmg, h)
    : rateObjectHit(t, p, dmg, fallDmg, h)
}

// uAIMisc.pas:523 (both overloads: Flags defaults to 0)
export function RateExplosion(Me: TGear, x: number, y: number, r: number, Flags = 0): number {
  const res = RealRateExplosion(Me, x, y, r, Flags)
  ResetTargets()
  return res
}

// uAIMisc.pas:534
export function RealRateExplosion(
  Me: TGear,
  x0: number,
  y: number,
  r: number,
  Flags: number,
): number {
  const x = round(CheckWrap(x0))
  addVirtualMe(Me)
  const erasure = (Flags & afErasesLand) !== 0 && (landState.GameFlags & gfSolidLand) === 0 ? r : 0
  const e: Expl = { x, y, r, Flags, erasure }
  let rate = 0
  let hadSkips = false
  const T = aiMisc.Targets
  for (let i = 0; i <= T.Count; i++) {
    const t = T.ar[i] as TTarget
    if (t.dead) continue
    if (t.matters) rate += rateExplosionTarget(Me, t, e)
    else hadSkips = true
  }
  return hadSkips && rate <= 0 ? BadTurn : rate
}

interface Shove {
  x: number
  y: number
  r: number
  power: number
  dX: number
  dY: number
  Flags: number
}

// uAIMisc.pas:658 one target of RateShove
function rateShoveTarget(Me: TGear, t: TTarget, s: Shove): number {
  const px = t.Point.X - s.x
  const py = t.Point.Y - s.y
  let dmg = 0
  if (Math.abs(px) + Math.abs(py) < s.r) dmg = s.r - Math.trunc(Math.sqrt(sqr(px) + sqr(py)))
  if (dmg <= 0) return 0
  const p = { x: t.Point.X, y: t.Point.Y - 2 }
  let fallDmg = 0
  if ((s.Flags & afSetSkip) !== 0) t.skip = true
  if (!t.dead && (s.Flags & afTrackFall) !== 0 && t.Score > 0 && s.power < t.Score) {
    const dX = explosivesStill(t, s.dX, s.dY, false) ? 0 : s.dX
    fallDmg = Math.trunc(TraceShoveFall(p, vec(dX, s.dY), t) * aiMisc.dmgMod)
  }
  const h: HitRule = {
    Me,
    scale: 1,
    subFlags: afErasesLand | afTrackFall,
    objFlags: afErasesLand | (s.Flags & afTrackFall),
    subDiv: 1024,
    killNear: s.dX < 0.035,
    bonus: false,
  }
  return t.Kind === TGearType.gtHedgehog
    ? rateHogHit(t, p, s.power, fallDmg, h)
    : rateObjectHit(t, p, dmg, fallDmg, h)
}

export interface ShoveParams {
  x: number
  y: number
  r: number
  power: number
  kick: number
  gdX: number
  gdY: number
  Flags: number
}

// uAIMisc.pas:642 (Pascal positional params → ShoveParams)
export function RateShove(Me: TGear, a: ShoveParams): number {
  const s: Shove = {
    x: a.x,
    y: a.y,
    r: a.r,
    power: a.power,
    dX: a.gdX * 0.01 * a.kick,
    dY: a.gdY * 0.01 * a.kick,
    Flags: a.Flags,
  }
  let rate = 0
  let hadSkips = false
  const T = aiMisc.Targets
  for (let i = 0; i < T.Count; i++) {
    const t = T.ar[i] as TTarget
    if (t.skip) {
      if ((a.Flags & afSetSkip) === 0) t.skip = false
    } else if (t.matters) rate += rateShoveTarget(Me, t, s)
    else hadSkips = true
  }
  const res = hadSkips && rate <= 0 ? BadTurn : rate * 1024
  ResetTargets()
  return res
}

// uAIMisc.pas:763 one target of RateShotgun
function rateShotTarget(Me: TGear, t: TTarget, s: Shove, erasure: number): number {
  const baseDmg = cHHRadius + cShotgunRadius + 4
  const px = t.Point.X - s.x
  const py = t.Point.Y - s.y
  let dmg = 0
  if (Math.abs(px) + Math.abs(py) < baseDmg) {
    dmg = Math.min(baseDmg - Math.trunc(Math.sqrt(sqr(px) + sqr(py))), 25)
    dmg = Math.trunc(dmg * aiMisc.dmgMod)
  }
  if (dmg <= 0) return 0
  const p = { x: t.Point.X, y: t.Point.Y }
  let fallDmg = 0
  if (!t.dead && t.Score > 0 && dmg < t.Score) {
    let dX = (s.dX * dmg) / t.Density
    const dY = (s.dY * dmg) / t.Density
    dX = dX < 0 ? dX - 0.01 : dX + 0.01
    if (explosivesStill(t, dX, dY, false)) dX = 0
    fallDmg = explosionFallDmg(s, p, vec(dX, dY), erasure, t)
  }
  const h: HitRule = {
    Me,
    scale: 1,
    subFlags: afErasesLand | afTrackFall,
    objFlags: afErasesLand | afTrackFall,
    subDiv: 1024,
    killNear: Math.abs(s.dX) < 0.035,
    bonus: false,
  }
  return t.Kind === TGearType.gtHedgehog
    ? rateHogHit(t, p, dmg, fallDmg, h)
    : rateObjectHit(t, p, dmg, fallDmg, h)
}

// uAIMisc.pas:729
export function RateShotgun(Me: TGear, gdX: number, _gdY: number, x: number, y: number): number {
  // Pascal quirk kept: gdY := gdX * 0.01
  const s: Shove = { x, y, r: 0, power: 0, dX: gdX * 0.01, dY: gdX * 0.01 * 0.01, Flags: 0 }
  addVirtualMe(Me)
  const erasure = (landState.GameFlags & gfSolidLand) === 0 ? cShotgunRadius : 0
  let rate = 0
  let hadSkips = false
  const T = aiMisc.Targets
  for (let i = 0; i <= T.Count; i++) {
    const t = T.ar[i] as TTarget
    if (t.dead) continue
    if (t.matters) rate += rateShotTarget(Me, t, s, erasure)
    else hadSkips = true
  }
  const res = hadSkips && rate <= 0 ? BadTurn : rate * 1024
  ResetTargets()
  return res
}

// uAIMisc.pas:835 hammer hit radius is 8, shift against the attacker 10
export function RateHammer(Me: TGear): number {
  const x = hwRound(Me.X) + hwSign(Me.dX) * 10
  const y = hwRound(Me.Y)
  let rate = 0
  let hadSkips = false
  const T = aiMisc.Targets
  for (let i = 0; i < T.Count; i++) {
    const t = T.ar[i] as TTarget
    if (!t.matters) hadSkips = true
    else if (
      t.Kind === TGearType.gtHedgehog &&
      Math.abs(t.Point.X - x) + Math.abs(t.Point.Y - y) < 18 &&
      Math.trunc(Math.sqrt(sqr(t.Point.X - x) + sqr(t.Point.Y - y))) <= 18
    )
      rate += t.Score > 0 ? div(t.Score, 3) : div(div(t.Score, 3) * aiMisc.friendlyfactor, 100)
  }
  return hadSkips && rate <= 0 ? BadTurn : rate * 1024
}

// uAIMisc.pas:877 jump start; false = cannot jump
function startJump(Gear: TGear, JumpType: TJumpType): boolean {
  if (JumpType === TJumpType.jmpHJump) {
    if (TestCollisionYwithGear(Gear, -1) !== 0) return false
    Gear.dY = hwNeg(_0_2)
    Gear.dX = SignAs(cLittle, Gear.dX)
    Gear.State |= gstMoving | gstHHJumping
    return true
  }
  const dir = hwSign(Gear.dX)
  if (TestCollisionYwithGear(Gear, -1) !== 0) {
    if (TestCollisionXwithXYShift(Gear, _0, -2, dir) === 0) Gear.Y = hwSub(Gear.Y, int2hwFloat(2))
    else if (TestCollisionXwithXYShift(Gear, _0, -1, dir) === 0) Gear.Y = hwSub(Gear.Y, _1)
  }
  if (TestCollisionXwithGear(Gear, dir) !== 0 || TestCollisionYwithGear(Gear, -1) !== 0)
    return false
  Gear.dY = hwNeg(_0_15)
  Gear.dX = SignAs(_0_15, Gear.dX)
  Gear.State |= gstMoving | gstHHJumping
  return true
}

// uAIMisc.pas:937 landed: the jump counts if it got high (hjump) or far (ljump) enough
function jumpLanded(Gear: TGear, JumpType: TJumpType, b: Pt, GoInfo: TGoInfo): boolean {
  Gear.State &= ~(gstMoving | gstHHJumping)
  Gear.dY = _0
  const ok =
    JumpType === TJumpType.jmpHJump
      ? b.y - hwRound(Gear.Y) > 5
      : Math.abs(b.x - hwRound(Gear.X)) > 30
  if (ok) {
    GoInfo.JumpType = JumpType
    GoInfo.Ticks += 300 + 300 // 300 before jump, 300 after
  }
  return ok
}

// uAIMisc.pas:866
function HHJump(Gear: TGear, JumpType: TJumpType, GoInfo: TGoInfo): boolean {
  GoInfo.Ticks = 0
  GoInfo.JumpType = TJumpType.jmpNone
  const b = { x: hwRound(Gear.X), y: hwRound(Gear.Y) }
  if (JumpType === TJumpType.jmpNone || !startJump(Gear, JumpType)) return false
  // Pascal only steps while gstMoving, which startJump set and only landing clears
  while (true) {
    const r = jumpStep(Gear, JumpType, b, GoInfo)
    if (r !== null) return r
  }
}

// uAIMisc.pas:914 one tick of HHJump: null = still flying
function jumpStep(Gear: TGear, JumpType: TJumpType, b: Pt, GoInfo: TGoInfo): boolean | null {
  if (CheckCoordInWater(hwRound(Gear.X), hwRound(Gear.Y) + cHHRadius)) return false
  if (GoInfo.Ticks === 350 && !hwGt(hwAbs(Gear.dX), cLittle) && hwLt(Gear.dY, hwNeg(_0_02))) {
    Gear.dY = hwNeg(_0_25)
    Gear.dX = SignAs(_0_02, Gear.dX)
  }
  if (TestCollisionXwithGear(Gear, hwSign(Gear.dX)) !== 0) Gear.dX = SignAs(cLittle, Gear.dX)
  Gear.X = hwAdd(Gear.X, Gear.dX)
  GoInfo.Ticks++
  Gear.dY = hwAdd(Gear.dY, vars.cGravity)
  if (hwGt(Gear.dY, _0_4)) return false
  if (Gear.dY.isNegative && TestCollisionYwithGear(Gear, -1) !== 0) Gear.dY = _0
  Gear.Y = hwAdd(Gear.Y, Gear.dY)
  if (!Gear.dY.isNegative && TestCollisionYwithGear(Gear, 1) !== 0)
    return jumpLanded(Gear, JumpType, b, GoInfo)
  return null
}

// uAIMisc.pas:990 falling part of HHGo: null = keep going
function hhFall(
  Gear: TGear,
  AltGear: TGear,
  GoInfo: TGoInfo,
  pv: Pt & { tY: number },
): boolean | null {
  GoInfo.Ticks++
  Gear.dY = hwAdd(Gear.dY, vars.cGravity)
  if (hwGt(Gear.dY, _0_4)) {
    GoInfo.FallPix = 0
    // try ljump instead of fall with damage
    HHJump(AltGear, TJumpType.jmpLJump, GoInfo)
    if ((AltGear.Hedgehog?.BotLevel ?? 0) < 4) AddWalkBonus(pv.x, pv.tY, 175, -20)
    return false
  }
  Gear.Y = hwAdd(Gear.Y, Gear.dY)
  if (hwRound(Gear.Y) > pv.y) GoInfo.FallPix++
  if (TestCollisionYwithGear(Gear, 1) !== 0) {
    GoInfo.Ticks += 410
    Gear.State &= ~(gstMoving | gstHHJumping)
    Gear.dY = _0
    // try ljump instead of fall
    HHJump(AltGear, TJumpType.jmpLJump, GoInfo)
    return true
  }
  return null
}

// uAIMisc.pas:1018 usual walk; true = we have moved for 1 px
function walkStep(Gear: TGear, GoInfo: TGoInfo, pX: number): boolean {
  Gear.dX = SignAs(cLittle, Gear.dX)
  if (MakeHedgehogsStep(Gear)) GoInfo.Ticks += cHHStepTicks
  return pX !== hwRound(Gear.X) && (Gear.State & gstMoving) === 0
}

// uAIMisc.pas:982 walked into water: weaker bots learn to avoid the spot
function drowned(AltGear: TGear, pX: number, tY: number): boolean {
  if ((AltGear.Hedgehog?.BotLevel ?? 0) < 4) AddWalkBonus(pX, tY, 250, -40)
  return false
}

// uAIMisc.pas:959 simulate walking 1 px (Gear is a copy; AltGear receives the start state)
export function HHGo(Gear: TGear, AltGear: TGear, GoInfo: TGoInfo): boolean {
  Gear.CollisionMask = lfNotCurHogCrate
  Gear.dX = SignAs(Gear.dX, (Gear.Message & gmLeft) === 0 ? _1 : hwNeg(_1))
  Object.assign(AltGear, Gear)
  GoInfo.Ticks = 0
  GoInfo.FallPix = 0
  GoInfo.JumpType = TJumpType.jmpNone
  const tY = hwRound(Gear.Y)
  let pX: number
  let pY: number
  do {
    pX = hwRound(Gear.X)
    pY = hwRound(Gear.Y)
    if (CheckCoordInWater(pX, pY + cHHRadius)) return drowned(AltGear, pX, tY)
    if ((Gear.State & gstMoving) !== 0) {
      const r = hhFall(Gear, AltGear, GoInfo, { x: pX, y: pY, tY })
      if (r !== null) return r
      continue
    }
    if (walkStep(Gear, GoInfo, pX)) return true
  } while (!(pX === hwRound(Gear.X) && pY === hwRound(Gear.Y) && (Gear.State & gstMoving) === 0))
  HHJump(AltGear, TJumpType.jmpHJump, GoInfo)
  return false
}

// uAIMisc.pas:1032
export const AIrndSign = (num: number): number => (random(2) === 0 ? num : -num)

// uAIMisc.pas:1040 (level 2 doesn't track falls on most things)
export function AIrndOffset(targ: TTarget, Level: number): number {
  if (Level !== 1) return 0
  return targ.Radius * (random(7) - 3) * 2
}

// uAIMisc.pas:1048
export function initAIMisc(): void {
  aiMisc.friendlyfactor = 300
  AwareOfExplosion(0, 0, 0)
  aiMisc.walkbonuses.Count = 0
}

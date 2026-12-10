// Port of uAIAmmoTests.pas: per-weapon attack tests. Each test simulates shots at one target with
// Pascal `real` math against Land and rates the outcome (uAIMisc Rate*). Unsynced randomness only.
import {
  cakeDmg,
  cBombsSpeed,
  cMaxAngle,
  cMaxPower,
  cPowerDivisor,
  gfSolidLand,
  lfNotCurHogCrate,
} from "../consts.ts"
import { hw, hwAdd, hwFloat2Float, hwRound, hwSign, hwSub } from "../fixed.ts"
import { _0, _1, _3 } from "../fixedConsts.ts"
import { TGear } from "../gears/gear.ts"
import { cakeStep } from "../gears/handlers/cake.ts"
import { landState } from "../land/land.ts"
import { TAmmoType, TGearType, TWorldEdge } from "../types.ts"
import { vars } from "../variables.ts"
import {
  AIrndOffset,
  AIrndSign,
  afErasesLand,
  afSetSkip,
  afTrackFall,
  aiMisc,
  BadTurn,
  CheckWrap,
  KillScore,
  RateExplosion,
  RateHammer,
  RateShotgun,
  RateShove,
  random,
  TestColl,
  TestCollExcludingMe,
  TestCollExcludingObjects,
  type TTarget,
} from "./misc.ts"

export const amtest_Rare = 0x01 // check only several positions
export const amtest_NoTarget = 0x02 // each pos, but no targetting
export const amtest_MultipleAttacks = 0x04 // test could result in multiple attacks, set AttacksNum

export const aiTests = { windSpeed: 0 }

// uAIAmmoTests.pas:31
export interface TAttackParams {
  Time: number
  AttacksNum: number
  Angle: number
  Power: number
  ExplX: number
  ExplY: number
  ExplR: number
  AttackPutX: number
  AttackPutY: number
}

export const newAttackParams = (): TAttackParams => ({
  Time: 0,
  AttacksNum: 0,
  Angle: 0,
  Power: 0,
  ExplX: 0,
  ExplY: 0,
  ExplR: 0,
  AttackPutX: 0,
  AttackPutY: 0,
})

export type TAmmoTestProc = (Me: TGear, Targ: TTarget, Level: number, ap: TAttackParams) => number
export interface TAmmoTest {
  proc: TAmmoTestProc
  flags: number
}

// uUtils.pas:423
const DxDy2AttackAnglef = (dY: number, dX: number): number =>
  Math.trunc(Math.atan2(dY, dX) * (cMaxAngle / Math.PI))

// uAIAmmoTests.pas:134
const Metric = (x1: number, y1: number, x2: number, y2: number): number =>
  Math.abs(x1 - x2) + Math.abs(y1 - y2)

interface Pt {
  x: number
  y: number
}

interface Flight {
  x: number
  y: number
  dX: number
  dY: number
  t: number
}

// uAIAmmoTests.pas:173 fly a rocket (wind-affected) until it hits land or runs out of time
function flyRocket(Me: TGear, f: Flight, extraTime: number): void {
  const wind = aiTests.windSpeed
  const g = vars.cGravityf
  const isCur = Me === vars.CurrentHedgehog?.Gear
  const hogGear = Me.Hedgehog?.Gear as TGear
  while (true) {
    f.x = CheckWrap(f.x) + f.dX
    f.y += f.dY
    f.dX += wind
    f.dY += g
    f.t--
    const tx = Math.trunc(f.x)
    const ty = Math.trunc(f.y)
    if (isCur ? TestColl(tx, ty, 5) : TestCollExcludingMe(hogGear, tx, ty, 5)) return
    if (f.t < -extraTime) return
  }
}

// uAIAmmoTests.pas:184 rating of the impact point
function rateBazookaHit(Me: TGear, Targ: TTarget, Level: number, f: Flight): number {
  const EX = Math.trunc(f.x)
  const EY = Math.trunc(f.y)
  let value = BadTurn
  if (f.t >= -300)
    value =
      Level === 1
        ? RateExplosion(Me, EX, EY, 101, afTrackFall | afErasesLand)
        : RateExplosion(Me, EX, EY, 101)
  if (value === 0 && Targ.Kind === TGearType.gtHedgehog && Targ.Score > 0)
    value =
      (landState.GameFlags & gfSolidLand) === 0
        ? 1024 - Math.trunc(Metric(Targ.Point.X, Targ.Point.Y, EX, EY) / 64)
        : BadTurn
  return value
}

// uAIAmmoTests.pas:139
export function TestBazooka(Me: TGear, Targ: TTarget, Level: number, ap: TAttackParams): number {
  const cExtraTime = 300
  const mX = hwFloat2Float(Me.X)
  const mY = hwFloat2Float(Me.Y)
  const { leftX, rightX } = landState
  const wrap = landState.WorldEdge === TWorldEdge.weWrap
  const targXWrap =
    Targ.Point.X < mX ? Targ.Point.X + (rightX - leftX) : Targ.Point.X - (rightX - leftX)
  const wind = aiTests.windSpeed
  ap.Time = 0
  ap.ExplR = 0
  let rTime = 350
  let valueResult = BadTurn
  do {
    rTime += 300 + Level * 50 + random(300)
    const tx = wrap && random(2) === 0 ? targXWrap : Targ.Point.X
    const Vx = -wind * rTime * 0.5 + (tx + AIrndSign(2) + AIrndOffset(Targ, Level) - mX) / rTime
    const Vy = vars.cGravityf * rTime * 0.5 - (Targ.Point.Y + 1 - mY) / rTime
    const r = Vx * Vx + Vy * Vy
    if (r <= 1) {
      const f: Flight = { x: mX, y: mY, dX: Vx, dY: -Vy, t: rTime }
      flyRocket(Me, f, cExtraTime)
      const value = rateBazookaHit(Me, Targ, Level, f)
      if (valueResult < value || (valueResult === value && Level < 3)) {
        ap.Angle = DxDy2AttackAnglef(Vx, Vy) + AIrndSign(random((Level - 1) * 9))
        ap.Power = Math.trunc(Math.sqrt(r) * cMaxPower) - random((Level - 1) * 17 + 1)
        ap.ExplR = 100
        ap.ExplX = Math.trunc(f.x)
        ap.ExplY = Math.trunc(f.y)
        valueResult = value
      }
    }
  } while (rTime <= 5050 - Level * 800)
  return valueResult
}

// shared `until` of the flight loops: current hog tests plain land, others exclude their own body
function collides(Me: TGear, x: number, y: number, r: number): boolean {
  const hogGear = Me.Hedgehog?.Gear as TGear
  return Me === vars.CurrentHedgehog?.Gear
    ? TestColl(x, y, r)
    : TestCollExcludingMe(hogGear, x, y, r)
}

// uAIAmmoTests.pas:534 fly a bomb (no wind) until it hits land or the fuse time is spent
function flyBomb(Me: TGear, f: Flight, wrap: boolean, radius = 5): void {
  do {
    if (wrap) f.x = CheckWrap(f.x)
    f.x += f.dX
    f.y += f.dY
    f.dY += vars.cGravityf
    f.t--
  } while (!(collides(Me, Math.trunc(f.x), Math.trunc(f.y), radius) || f.t === 0))
}

// uAIAmmoTests.pas:534
export function TestGrenade(Me: TGear, Targ: TTarget, Level: number, ap: TAttackParams): number {
  const tDelta = 24
  const mX = hwFloat2Float(Me.X)
  const mY = hwFloat2Float(Me.Y)
  const { leftX, rightX } = landState
  const wrap = landState.WorldEdge === TWorldEdge.weWrap
  const targXWrap =
    Targ.Point.X < mX ? Targ.Point.X + (rightX - leftX) : Targ.Point.X - (rightX - leftX)
  let valueResult = BadTurn
  let TestTime = 0
  ap.ExplR = 0
  do {
    TestTime += 1000
    const tx = wrap && random(2) === 0 ? targXWrap : Targ.Point.X
    const Vx = (tx + AIrndOffset(Targ, Level) - mX) / (TestTime + tDelta)
    const Vy =
      vars.cGravityf * Math.trunc((TestTime + tDelta) / 2) -
      (Targ.Point.Y - mY) / (TestTime + tDelta)
    const r = Vx * Vx + Vy * Vy
    if (r > 1) continue
    const f: Flight = { x: mX, y: mY, dX: Vx, dY: -Vy, t: TestTime }
    flyBomb(Me, f, wrap)
    const EX = Math.trunc(f.x)
    const EY = Math.trunc(f.y)
    let Score = BadTurn
    if (f.t < 50) {
      Score =
        Level === 1
          ? RateExplosion(Me, EX, EY, 101, afTrackFall | afErasesLand)
          : RateExplosion(Me, EX, EY, 101)
    }
    if (valueResult < Score && Score > 0) {
      ap.Angle = DxDy2AttackAnglef(Vx, Vy) + AIrndSign(random(Level * 3))
      ap.Power = Math.trunc(Math.sqrt(r) * cMaxPower) + AIrndSign(random(Level) * 20)
      ap.Time = TestTime
      ap.ExplR = 100
      ap.ExplX = EX
      ap.ExplY = EY
      valueResult = Score
    }
  } while (TestTime <= 4500 - Level * 512)
  return valueResult
}

// uAIAmmoTests.pas:654
export function TestWatermelon(Me: TGear, Targ: TTarget, Level: number, ap: TAttackParams): number {
  const tDelta = 24
  const mX = hwFloat2Float(Me.X)
  const mY = hwFloat2Float(Me.Y)
  const { leftX, rightX } = landState
  const wrap = landState.WorldEdge === TWorldEdge.weWrap
  const targXWrap =
    Targ.Point.X < mX ? Targ.Point.X + (rightX - leftX) : Targ.Point.X - (rightX - leftX)
  let valueResult = BadTurn
  let TestTime = 500
  ap.ExplR = 0
  do {
    TestTime += 900
    const tx = wrap && random(2) === 0 ? targXWrap : Targ.Point.X
    const Vx = (tx - mX) / (TestTime + tDelta)
    const Vy =
      vars.cGravityf * Math.trunc((TestTime + tDelta) / 2) -
      (Targ.Point.Y - 50 - mY) / (TestTime + tDelta)
    const r = Vx * Vx + Vy * Vy
    if (r > 1) continue
    const f: Flight = { x: mX, y: mY, dX: Vx, dY: -Vy, t: TestTime }
    flyBomb(Me, f, true, 6) // CheckWrap is a no-op unless weWrap
    const EX = Math.trunc(f.x)
    const EY = Math.trunc(f.y)
    const Score =
      f.t < 50 ? RateExplosion(Me, EX, EY, 200) + RateExplosion(Me, EX, EY + 120, 200) : BadTurn
    if (valueResult < Score) {
      ap.Angle = DxDy2AttackAnglef(Vx, Vy) + AIrndSign(random(Level))
      ap.Power = Math.trunc(Math.sqrt(r) * cMaxPower) + AIrndSign(random(Level) * 15)
      ap.Time = Math.trunc(TestTime / 1000) * 1000
      ap.ExplR = 300
      ap.ExplX = EX
      ap.ExplY = EY
      valueResult = Score
    }
  } while (TestTime !== 4100)
  return valueResult
}

// uAIAmmoTests.pas:597
export function TestClusterBomb(
  Me: TGear,
  Targ: TTarget,
  Level: number,
  ap: TAttackParams,
): number {
  const tDelta = 24
  const mX = hwFloat2Float(Me.X)
  const mY = hwFloat2Float(Me.Y)
  let valueResult = BadTurn
  let TestTime = 500
  ap.ExplR = 0
  do {
    TestTime += 900
    // overshoot slightly, pays better in terms of hitting with the cluster
    const aimX = mX < Targ.Point.X ? Targ.Point.X + 10 : Targ.Point.X - 10
    const Vx = (aimX - mX) / (TestTime + tDelta)
    const Vy =
      vars.cGravityf * Math.trunc((TestTime + tDelta) / 2) -
      (Targ.Point.Y - 50 - mY) / (TestTime + tDelta)
    const r = Vx * Vx + Vy * Vy
    if (r > 1) continue
    const f: Flight = { x: mX, y: mY, dX: Vx, dY: -Vy, t: TestTime }
    flyBomb(Me, f, false)
    const EX = Math.trunc(f.x)
    const EY = Math.trunc(f.y)
    const Score = f.t < 50 ? RateExplosion(Me, EX, EY, 41) : BadTurn
    if (Score > 0) {
      ap.Angle = DxDy2AttackAnglef(Vx, Vy) + AIrndSign(random(Level * 2))
      ap.Power = Math.trunc(Math.sqrt(r) * cMaxPower) + AIrndSign(random(Level) * 15)
      ap.Time = Math.trunc(TestTime / 1000) * 1000
      ap.ExplR = 90
      ap.ExplX = EX
      ap.ExplY = EY
      valueResult = Score
    }
  } while (TestTime !== 4100)
  return valueResult
}

// uAIAmmoTests.pas:716 flight time of a mortar shell (power 1) to the target, 0 = out of reach
function Solve(TX: number, TY: number, MX: number, MY: number): number {
  const g = vars.cGravityf
  const A = g * g
  const B = -g * (TY - MY) - 1
  const C = (TY - MY) ** 2 + (TX - MX) ** 2
  let D = B * B - A * C
  if (D < 0) return 0
  D = Math.sqrt(D) - B
  return D >= 0 ? Math.trunc(Math.sqrt((D * 2) / A)) : 0
}

// uAIAmmoTests.pas:737 rating of the shell's impact
function rateMortarHit(Me: TGear, Targ: TTarget, f: Flight): number {
  const EY = Math.trunc(f.y)
  if (!(EY < landState.cWaterLine && f.dY >= 0)) return BadTurn
  const Score = RateExplosion(Me, Math.trunc(f.x), EY, 91)
  if (Score < 0) return BadTurn
  if (Score > 0) return Score
  if (f.dY > 0.15 && Targ.Kind === TGearType.gtHedgehog && Targ.Score > 0)
    return -Math.trunc(Math.abs(Targ.Point.Y - EY) / 32)
  return BadTurn
}

// uAIAmmoTests.pas:737
export function TestMortar(Me: TGear, Targ: TTarget, Level: number, ap: TAttackParams): number {
  ap.ExplR = 0
  const mX = hwFloat2Float(Me.X)
  const mY = hwFloat2Float(Me.Y)
  if (Level > 2) return BadTurn
  const TestTime = Solve(Targ.Point.X, Targ.Point.Y, Math.trunc(mX), Math.trunc(mY))
  if (TestTime === 0) return BadTurn
  const Vx = (Targ.Point.X - mX) / TestTime
  const Vy = vars.cGravityf * Math.trunc(TestTime / 2) - (Targ.Point.Y - mY) / TestTime
  const f: Flight = { x: mX, y: mY, dX: Vx, dY: -Vy, t: 0 }
  do {
    f.x += f.dX
    f.y += f.dY
    f.dY += vars.cGravityf
  } while (
    !(collides(Me, Math.trunc(f.x), Math.trunc(f.y), 4) || Math.trunc(f.y) > landState.cWaterLine)
  )
  const Score = rateMortarHit(Me, Targ, f)
  if (Score <= 0) return BadTurn
  ap.Angle = DxDy2AttackAnglef(Vx, Vy) + AIrndSign(random(Level))
  ap.Power = 1
  ap.ExplR = 100
  ap.ExplX = Math.trunc(f.x)
  ap.ExplY = Math.trunc(f.y)
  return Score
}

// uAIAmmoTests.pas:799 rating of a shot that hit land/hog at (rx, ry)
function rateShotgunHit(Me: TGear, Targ: TTarget, Level: number, v: Flight): number {
  const hit: Pt = { x: Math.trunc(v.x), y: Math.trunc(v.y) }
  let value = RateShotgun(Me, v.dX, v.dY, hit.x, hit.y)
  if (value === 0 && Targ.Kind === TGearType.gtHedgehog && Targ.Score > 0) {
    value =
      (landState.GameFlags & gfSolidLand) === 0
        ? 1024 - Math.trunc(Metric(Targ.Point.X, Targ.Point.Y, hit.x, hit.y) / 64)
        : BadTurn
  } else {
    value -= Level * 4000
  }
  // 27/20 is reuse bonus
  return Math.trunc((value * 27) / 20)
}

// uAIAmmoTests.pas:799
export function TestShotgun(Me: TGear, Targ: TTarget, Level: number, ap: TAttackParams): number {
  const MIN_RANGE = 80
  const MAX_RANGE = 400
  ap.ExplR = 0
  ap.Time = 0
  ap.Power = 1
  let x = hwFloat2Float(Me.X)
  let y = hwFloat2Float(Me.Y)
  const range = Metric(Math.trunc(x), Math.trunc(y), Targ.Point.X, Targ.Point.Y)
  if (range < MIN_RANGE || range > MAX_RANGE) return BadTurn
  const vX = ((Targ.Point.X - x) * 1) / 1024
  const vY = ((Targ.Point.Y - y) * 1) / 1024
  ap.Angle = DxDy2AttackAnglef(vX, -vY)
  const { LAND_WIDTH, LAND_HEIGHT } = landState
  do {
    x += vX
    y += vY
    if (collides(Me, Math.trunc(x), Math.trunc(y), 2)) {
      return rateShotgunHit(Me, Targ, Level, { x, y, dX: vX, dY: vY, t: 0 })
    }
  } while (
    !(
      Metric(Targ.Point.X, Targ.Point.Y, Math.trunc(x), Math.trunc(y)) < 4 ||
      x < 0 ||
      y < 0 ||
      Math.trunc(x) > LAND_WIDTH ||
      Math.trunc(y) > LAND_HEIGHT
    )
  )
  return BadTurn
}

// uAIAmmoTests.pas:852 walk the line to the target counting solid pixels (d, capped at 49)
function traceDeagle(from: Pt, step: Pt, Targ: TTarget): { x: number; y: number; d: number } {
  const { Land, LAND_WIDTH, LAND_HEIGHT, LAND_WIDTH_MASK, LAND_HEIGHT_MASK } = landState
  let { x, y } = from
  let d = 0
  let ix = Math.trunc(x)
  let iy = Math.trunc(y)
  if ((ix & LAND_WIDTH_MASK) === 0 && (iy & LAND_HEIGHT_MASK) === 0) {
    do {
      if (Land[iy * LAND_WIDTH + ix] !== 0) d++
      x += step.x
      y += step.y
      ix = Math.trunc(x)
      iy = Math.trunc(y)
    } while (
      !(
        Metric(Targ.Point.X, Targ.Point.Y, ix, iy) < 5 ||
        x < 0 ||
        y < 0 ||
        ix >= LAND_WIDTH ||
        iy >= LAND_HEIGHT ||
        d > 48
      )
    )
  }
  return { x: ix, y: iy, d }
}

// uAIAmmoTests.pas:852
export function TestDesertEagle(
  Me: TGear,
  Targ: TTarget,
  Level: number,
  ap: TAttackParams,
): number {
  if (Level > 4 || Targ.Score < 0 || Targ.Kind !== TGearType.gtHedgehog) return BadTurn
  ap.ExplR = 1
  ap.Time = 0
  ap.Power = 1
  const x = hwFloat2Float(Me.X)
  const y = hwFloat2Float(Me.Y)
  if (Metric(Math.trunc(x), Math.trunc(y), Targ.Point.X, Targ.Point.Y) < 20) return BadTurn
  const t = 2 / Math.sqrt((Targ.Point.X - x) ** 2 + (Targ.Point.Y - y) ** 2) // NOSONAR
  const vX = (Targ.Point.X - x) * t
  const vY = (Targ.Point.Y - y) * t
  ap.Angle = DxDy2AttackAnglef(vX, -vY)
  const end = traceDeagle({ x, y }, { x: vX, y: vY }, Targ)
  if (Metric(Targ.Point.X, Targ.Point.Y, end.x, end.y) >= 5) return BadTurn
  ap.AttacksNum = 1 + Math.trunc((end.d + 8) / 12)
  return (
    RateShove(Me, {
      x: Targ.Point.X,
      y: Targ.Point.Y,
      r: 1,
      power: 7,
      kick: 20,
      gdX: vX * 0.125,
      gdY: vY * 0.125,
      Flags: afTrackFall,
    }) - ap.AttacksNum
  )
}

// uAIAmmoTests.pas TestSniperRifle: walk the beam to the target, at most 22 solid pixels in between
function traceSniper(from: Pt, v: Pt, Targ: TTarget): { x: number; y: number } {
  const { Land, LAND_WIDTH, LAND_HEIGHT, LAND_WIDTH_MASK, LAND_HEIGHT_MASK } = landState
  let { x, y } = from
  let d = 0
  do {
    x += v.x
    y += v.y
    const ix = Math.trunc(x)
    const iy = Math.trunc(y)
    if (
      (ix & LAND_WIDTH_MASK) === 0 &&
      (iy & LAND_HEIGHT_MASK) === 0 &&
      (Land[iy * LAND_WIDTH + ix] as number) !== 0
    ) {
      d++
    }
  } while (
    !(
      Metric(Targ.Point.X, Targ.Point.Y, Math.trunc(x), Math.trunc(y)) < 4 ||
      x < 0 ||
      y < 0 ||
      Math.trunc(x) > LAND_WIDTH ||
      Math.trunc(y) > LAND_HEIGHT ||
      d > 22
    )
  )
  return { x, y }
}

// uAIAmmoTests.pas:905
export function TestSniperRifle(
  Me: TGear,
  Targ: TTarget,
  Level: number,
  ap: TAttackParams,
): number {
  if (Level > 3 || Targ.Score < 0 || Targ.Kind !== TGearType.gtHedgehog) return BadTurn
  ap.ExplR = 0
  ap.Time = 0
  ap.Power = 1
  const x = hwFloat2Float(Me.X)
  const y = hwFloat2Float(Me.Y)
  if (Metric(Math.trunc(x), Math.trunc(y), Targ.Point.X, Targ.Point.Y) < 40) return BadTurn
  const dist = Math.sqrt((Targ.Point.X - x) ** 2 + (Targ.Point.Y - y) ** 2) // NOSONAR
  const t = 1.5 / dist
  const vX = (Targ.Point.X - x) * t
  const vY = (Targ.Point.Y - y) * t
  ap.Angle = DxDy2AttackAnglef(vX, -vY)
  const end = traceSniper({ x, y }, { x: vX, y: vY }, Targ)
  if (Metric(Targ.Point.X, Targ.Point.Y, Math.trunc(end.x), Math.trunc(end.y)) >= 4) return BadTurn
  return RateShove(Me, {
    x: Targ.Point.X,
    y: Targ.Point.Y,
    r: 1,
    power: Math.trunc(dist * 0.025),
    kick: 20,
    gdX: vX * 0.166,
    gdY: vY * 0.166,
    Flags: afTrackFall,
  })
}

// uAIAmmoTests.pas:947
export function TestBaseballBat(
  Me: TGear,
  _Targ: TTarget,
  Level: number,
  ap: TAttackParams,
): number {
  const trackFall = Level < 3 ? afTrackFall : 0
  ap.ExplR = 0
  ap.Time = 0
  ap.Power = 1
  const x = hwRound(Me.X)
  const y = hwRound(Me.Y)
  let valueResult = 0
  for (let a = cMaxAngle / 2; a >= 0; a -= 15 + random(cMaxAngle / 16)) {
    const dx = Math.sin((a / cMaxAngle) * Math.PI) * 0.5
    const dy = Math.cos((a / cMaxAngle) * Math.PI) * 0.5
    const shove = { y: y + 2, r: 32, power: 30, kick: 115, Flags: trackFall }
    const v1 = RateShove(Me, { ...shove, x: x - 10, gdX: -dx, gdY: -dy })
    const v2 = RateShove(Me, { ...shove, x: x + 10, gdX: dx, gdY: -dy })
    if (v1 > valueResult || v2 > valueResult) {
      // don't encourage turning for no gain
      if (v2 > v1 || (v2 === v1 && !Me.dX.isNegative)) {
        ap.Angle = a
        valueResult = v2
      } else {
        ap.Angle = -a
        valueResult = v1
      }
    }
  }
  return valueResult <= 0 ? BadTurn : valueResult
}

// uAIAmmoTests.pas:999 rate the 10 punch shoves of one direction (dir = -1 left, 1 right)
function ratePunch(Me: TGear, p: { x: number; y: number; dir: number; trackFall: number }): number {
  const shove = { x: p.x + 5 * p.dir, r: 19, power: 30, kick: 40, gdX: 0.45 * p.dir, gdY: -0.9 }
  let v = 0
  for (let i = 0; i <= 8; i++) {
    v += RateShove(Me, { ...shove, y: p.y - 10 * i, Flags: p.trackFall | afSetSkip })
  }
  return v + RateShove(Me, { ...shove, y: p.y - 90, Flags: p.trackFall })
}

// uAIAmmoTests.pas:999
export function TestFirePunch(Me: TGear, _Targ: TTarget, Level: number, ap: TAttackParams): number {
  const trackFall = Level === 1 ? afTrackFall : 0
  ap.ExplR = 0
  ap.Time = 0
  ap.Power = 1
  const base = { x: hwRound(Me.X), y: hwRound(Me.Y) + 4, trackFall }
  const v1 = ratePunch(Me, { ...base, dir: -1 })
  const v2 = ratePunch(Me, { ...base, dir: 1 })
  let valueResult: number
  // don't encourage turning for no gain
  if (v2 > v1 || (v2 === v1 && !Me.dX.isNegative)) {
    ap.Angle = 1
    valueResult = v2
  } else {
    ap.Angle = -1
    valueResult = v1
  }
  return valueResult <= 0 ? BadTurn : valueResult
}

// uAIAmmoTests.pas:1409
export function TestDynamite(Me: TGear, _Targ: TTarget, Level: number, ap: TAttackParams): number {
  const dir = hwSign(Me.dX)
  let x = hwFloat2Float(Me.X) + dir * 7
  let y = hwFloat2Float(Me.Y)
  const dx = dir * 0.03
  let dy = 0
  for (let t = 5000; t > 0; t--) {
    x += dx
    dy += vars.cGravityf
    y += dy
    if (TestColl(Math.trunc(x), Math.trunc(y), 3)) break
  }
  const EX = Math.trunc(x)
  const EY = Math.trunc(y)
  const valueResult =
    Level === 1
      ? RateExplosion(Me, EX, EY, 76, afTrackFall | afErasesLand)
      : RateExplosion(Me, EX, EY, 76)
  if (valueResult <= 0) return BadTurn
  ap.Angle = 0
  ap.Power = 1
  ap.Time = 0
  ap.ExplR = 150
  ap.ExplX = EX
  ap.ExplY = EY
  return valueResult
}

// uAIAmmoTests.pas:1216 simulate the 10 bombs of an air strike: explosion rating per bomb
function dropAirBombs(Me: TGear, x0: number, y0: number): number[] {
  const bombsSpeed = hwFloat2Float(cBombsSpeed)
  const g = vars.cGravityf
  const alive = new Array<boolean>(10).fill(true)
  const dmg = new Array<number>(10).fill(0)
  let X = x0
  let Y = y0
  let dY = 0
  let fexit: boolean
  do {
    X += bombsSpeed
    Y += dY
    dY += g
    fexit = true
    for (let i = 0; i < 10; i++) {
      if (!alive[i]) continue
      fexit = false
      const bx = Math.trunc(X) + i * 30
      if (TestColl(bx, Math.trunc(Y), 4)) {
        alive[i] = false
        // 58 (instead of 60) for better prediction (hh moves after explosion of one of the rockets)
        dmg[i] = RateExplosion(Me, bx, Math.trunc(Y), 58)
      }
    }
  } while (!(fexit || Y > landState.cWaterLine))
  return dmg
}

// uAIAmmoTests.pas:1216
export function TestAirAttack(Me: TGear, Targ: TTarget, Level: number, ap: TAttackParams): number {
  const cShift = 4
  ap.ExplR = 0
  ap.Time = 0
  if (Level > 3 || vars.cGravityf === 0) return BadTurn
  ap.Angle = 0
  ap.AttackPutX = Targ.Point.X
  ap.AttackPutY = Targ.Point.Y
  const bombsSpeed = hwFloat2Float(cBombsSpeed)
  const x0 =
    Targ.Point.X -
    135 -
    cShift -
    bombsSpeed * Math.sqrt(((Targ.Point.Y + 128) * 2) / vars.cGravityf) // hh center - cShift
  const dmg = dropAirBombs(Me, x0, -128)
  let valueResult = 0
  for (let i = 0; i <= 5; i++) if (dmg[i] !== BadTurn) valueResult += dmg[i] as number
  let t = valueResult
  ap.AttackPutX = Targ.Point.X - 60
  for (let i = 0; i <= 3; i++) {
    if (dmg[i] === BadTurn) continue
    t += (dmg[i + 6] as number) - (dmg[i] as number)
    if (t > valueResult) {
      valueResult = t
      ap.AttackPutX = Targ.Point.X - 30 - cShift + i * 30
    }
  }
  return valueResult <= 0 ? BadTurn : valueResult
}

// uAIAmmoTests.pas:476 (dead in 1.0.3: the Vy precedence bug makes r > 1 for every time step)
// Pascal precedence kept: `... - Targ.Point.Y - meY / TestTime` divides only meY
export function TestMolotov(Me: TGear, Targ: TTarget, Level: number, ap: TAttackParams): number {
  const mX = hwFloat2Float(Me.X)
  const mY = hwFloat2Float(Me.Y)
  const { leftX, rightX } = landState
  const wrap = landState.WorldEdge === TWorldEdge.weWrap
  const targXWrap =
    Targ.Point.X < mX ? Targ.Point.X + (rightX - leftX) : Targ.Point.X - (rightX - leftX)
  let valueResult = BadTurn
  let TestTime = 0
  ap.ExplR = 0
  do {
    TestTime += 300
    const tx = wrap && random(2) === 0 ? targXWrap : Targ.Point.X
    const Vx = (tx - mX) / TestTime
    const Vy = vars.cGravityf * Math.trunc(TestTime / 2) - Targ.Point.Y - mY / TestTime
    const r = Vx * Vx + Vy * Vy
    if (r > 1) continue
    const f: Flight = { x: mX, y: mY, dX: Vx, dY: -Vy, t: TestTime }
    flyBomb(Me, f, true, 6) // CheckWrap is a no-op unless weWrap
    const EX = Math.trunc(f.x)
    const EY = Math.trunc(f.y)
    const Score = f.t < 50 ? RateExplosion(Me, EX, EY, 97) : BadTurn
    if (valueResult < Score) {
      ap.Angle = DxDy2AttackAnglef(Vx, Vy) + AIrndSign(random(Level))
      ap.Power = Math.trunc(Math.sqrt(r) * cMaxPower) + AIrndSign(random(Level) * 15)
      ap.ExplR = 100
      ap.ExplX = EX
      ap.ExplY = EY
      valueResult = Score
    }
  } while (TestTime <= 5050 - Level * 800)
  return valueResult
}

// uAIAmmoTests.pas TestWhip: rate two shoves per direction (the farthest one first, skipping its victim)
function rateWhip(Me: TGear, dir: number, trackFall: number): number {
  const x = hwRound(Me.X)
  const shove = { y: hwRound(Me.Y), r: 30, power: 30, kick: 25, gdX: dir, gdY: -0.8 }
  return (
    RateShove(Me, { ...shove, x: x + 13 * dir, Flags: trackFall | afSetSkip }) +
    RateShove(Me, { ...shove, x: x + 2 * dir, Flags: trackFall })
  )
}

// uAIAmmoTests.pas:1057
export function TestWhip(Me: TGear, _Targ: TTarget, Level: number, ap: TAttackParams): number {
  const trackFall = Level === 1 ? afTrackFall : 0
  ap.ExplR = 0
  ap.Time = 0
  ap.Power = 1
  const v1 = rateWhip(Me, -1, trackFall)
  const v2 = rateWhip(Me, 1, trackFall)
  let valueResult: number
  // don't encourage turning for no gain
  if (v2 > v1 || (v2 === v1 && !Me.dX.isNegative)) {
    ap.Angle = 1
    valueResult = v2
  } else {
    ap.Angle = -1
    valueResult = v1
  }
  return valueResult <= 0 ? BadTurn : valueResult + 1
}

// uAIAmmoTests.pas:1199
export function TestHammer(Me: TGear, _Targ: TTarget, _Level: number, ap: TAttackParams): number {
  ap.ExplR = 0
  ap.Time = 0
  ap.Power = 1
  ap.Angle = 0
  const rate = RateHammer(Me)
  return rate === 0 ? BadTurn : rate
}

// uAIAmmoTests.pas:323 drill rocket flight until the first land hit (no timer, waterline ends it)
function flyDrill(Me: TGear, f: Flight): void {
  const wind = aiTests.windSpeed
  do {
    f.x = CheckWrap(f.x) + f.dX
    f.y += f.dY
    f.dX += wind
    f.dY += vars.cGravityf
    f.t--
  } while (!(collides(Me, Math.trunc(f.x), Math.trunc(f.y), 5) || f.y > landState.cWaterLine))
}

// uAIAmmoTests.pas:323 follow the drill through the land towards the target; returns the remaining timer
function drillThrough(Targ: TTarget, f: Flight): number {
  const { LAND_WIDTH, LAND_HEIGHT } = landState
  let timer = 500
  const t2 = 0.5 / Math.sqrt(f.dX * f.dX + f.dY * f.dY) // NOSONAR
  f.dX *= t2
  f.dY *= t2
  do {
    f.x += f.dX
    f.y += f.dY
    timer--
  } while (
    !(
      Metric(Targ.Point.X, Targ.Point.Y, Math.trunc(f.x), Math.trunc(f.y)) < 22 ||
      f.x < 0 ||
      f.y < 0 ||
      Math.trunc(f.x) > LAND_WIDTH ||
      Math.trunc(f.y) > LAND_HEIGHT ||
      !TestCollExcludingObjects(Math.trunc(f.x), Math.trunc(f.y), 5) ||
      timer === 0
    )
  )
  return timer
}

// uAIAmmoTests.pas:323 one drill shot: flight, burrow, rating (null: Pascal `exit(BadTurn)`);
// `drill.timer` outlives the shot: Pascal sets it once before the loop, a shot that doesn't burrow keeps the stale value
function drillShot(
  Me: TGear,
  Targ: TTarget,
  f: Flight,
  drill: { timer: number; Level: number },
): number | null {
  flyDrill(Me, f)
  const off = () => Metric(Targ.Point.X, Targ.Point.Y, Math.trunc(f.x), Math.trunc(f.y)) > 21
  if (TestCollExcludingObjects(Math.trunc(f.x), Math.trunc(f.y), 5) && off()) {
    drill.timer = drillThrough(Targ, f)
  }
  const EX = Math.trunc(f.x)
  const EY = Math.trunc(f.y)
  // keep the AI from expecting a drowning out of firing into water
  if (EY < landState.cWaterLine - 5 && drill.timer > 0 && off()) return null
  return drill.Level === 1
    ? RateExplosion(Me, EX, EY, 101, afTrackFall | afErasesLand)
    : RateExplosion(Me, EX, EY, 101)
}

// uAIAmmoTests.pas:323
export function TestDrillRocket(
  Me: TGear,
  Targ: TTarget,
  Level: number,
  ap: TAttackParams,
): number {
  if (Level > 3) return BadTurn
  const mX = hwFloat2Float(Me.X)
  const mY = hwFloat2Float(Me.Y)
  const wind = aiTests.windSpeed
  const { leftX, rightX } = landState
  const wrap = landState.WorldEdge === TWorldEdge.weWrap
  const targXWrap =
    Targ.Point.X < mX ? Targ.Point.X + (rightX - leftX) : Targ.Point.X - (rightX - leftX)
  ap.Time = 0
  ap.ExplR = 0
  let rTime = 350
  let valueResult = BadTurn
  const drill = { timer: 0, Level }
  do {
    rTime += 300 + Level * 50 + random(300)
    const tx = wrap && random(2) === 0 ? targXWrap : Targ.Point.X
    const Vx = -wind * rTime * 0.5 + (tx + AIrndSign(2) - mX) / rTime
    const Vy = vars.cGravityf * rTime * 0.5 - (Targ.Point.Y - 35 - mY) / rTime
    const r = Vx * Vx + Vy * Vy
    if (r <= 1) {
      const f: Flight = { x: mX, y: mY, dX: Vx, dY: -Vy, t: rTime }
      const value = drillShot(Me, Targ, f, drill)
      if (value === null) return BadTurn
      if (valueResult <= value) {
        ap.Angle = DxDy2AttackAnglef(Vx, Vy) + AIrndSign(random((Level - 1) * 9))
        ap.Power = Math.trunc(Math.sqrt(r) * cMaxPower) - random((Level - 1) * 17 + 1)
        ap.ExplR = 100
        ap.ExplX = Math.trunc(f.x)
        ap.ExplY = Math.trunc(f.y)
        valueResult = value - 2500 // slightly less attractive than a bazooka, to prevent waste
      }
    }
  } while (rTime <= 5050 - Level * 800)
  return valueResult
}

const beeHit = (Me: TGear, tx: number, ty: number): boolean =>
  Me === vars.CurrentHedgehog?.Gear
    ? TestColl(tx, ty, 5)
    : TestCollExcludingMe(Me.Hedgehog?.Gear as TGear, tx, ty, 5)

interface BeeResult {
  v: number
  eX: number
  eY: number
}

// uAIAmmoTests.pas:215 (calcBeeFlight) rating of the impact point
function rateBeeHit(Me: TGear, f: Flight): BeeResult {
  const eX = Math.trunc(f.x)
  const eY = Math.trunc(f.y)
  return { v: RateExplosion(Me, eX, eY, 101, afTrackFall | afErasesLand), eX, eY }
}

// uAIAmmoTests.pas:215 parabola flight before activation; true when it hit something
function beeParabola(Me: TGear, f: Flight): boolean {
  const waterLine = landState.cWaterLine
  let t = 500
  let hit = false
  do {
    f.x += f.dX
    f.y += f.dY
    f.dY += vars.cGravityf
    hit = beeHit(Me, Math.trunc(f.x), Math.trunc(f.y))
    t--
  } while (t !== 0 && f.y < waterLine && !hit)
  return hit
}

// uAIAmmoTests.pas:215 activated bee homes in on (tX, tY) keeping its speed; true when it hit something
function beeHoming(Me: TGear, f: Flight, tX: number, tY: number): boolean {
  let t = 5000
  const speed = Math.sqrt(f.dX * f.dX + f.dY * f.dY) // NOSONAR
  let hit = false
  do {
    if ((t & 0xf) === 0) {
      f.dX += 0.000_064 * (tX - f.x) // NOSONAR
      f.dY += 0.000_064 * (tY - f.y) // NOSONAR
      const d = speed / Math.sqrt(f.dX * f.dX + f.dY * f.dY) // NOSONAR
      f.dX *= d
      f.dY *= d
    }
    f.x += f.dX
    f.y += f.dY
    hit = beeHit(Me, Math.trunc(f.x), Math.trunc(f.y))
    t--
  } while (t !== 0 && !hit)
  return hit
}

// uAIAmmoTests.pas:215
function calcBeeFlight(Me: TGear, f: Flight, Targ: TTarget): BeeResult {
  if (beeParabola(Me, f) || beeHoming(Me, f, Targ.Point.X, Targ.Point.Y)) return rateBeeHit(Me, f)
  return { v: BadTurn, eX: 0, eY: 0 }
}

// uAIAmmoTests.pas:270
function TestBee(Me: TGear, Targ: TTarget, Level: number, ap: TAttackParams): number {
  if (Level > 1) return BadTurn
  let valueResult = BadTurn
  for (let i = 0; i <= 8; i++) {
    for (let j = 0; j <= 1; j++) {
      const p = random(cMaxPower - 200) + 180
      const a = j === 0 ? -(i * 120) : i * 120
      const f: Flight = {
        x: hwFloat2Float(Me.X),
        y: hwFloat2Float(Me.Y),
        dX: (Math.sin((a * Math.PI) / 2048) * p) / cPowerDivisor,
        dY: (-Math.cos((a * Math.PI) / 2048) * p) / cPowerDivisor,
        t: 0,
      }
      const r = calcBeeFlight(Me, f, Targ)
      if (r.v > valueResult) {
        ap.ExplR = 100
        ap.ExplX = r.eX
        ap.ExplY = r.eY
        ap.Angle = a
        ap.Power = p
        valueResult = r.v
      }
    }
  }
  ap.AttackPutX = Targ.Point.X
  ap.AttackPutY = Targ.Point.Y
  return valueResult > 0 ? valueResult - 5000 : BadTurn // no digging
}

// uAIAmmoTests.pas:TestKamikaze rating of the hog standing at (x, y) flying with x speed cx
const kamikazeShove = (Me: TGear, x: number, y: number, cx: number, flags: number): number =>
  RateShove(Me, {
    x: Math.trunc(x),
    y: Math.trunc(y),
    r: 30,
    power: 30,
    kick: 25,
    gdX: cx,
    gdY: -0.9,
    Flags: flags,
  })

// uAIAmmoTests.pas:TestKamikaze hog standing on the target: also try flying straight down both ways
function kamikazeDown(Me: TGear, cx: number, dy: number, trackFall: number): number {
  const tx = Math.trunc(hwFloat2Float(Me.X))
  let y = hwFloat2Float(Me.Y)
  let v = kamikazeShove(Me, tx, y, -cx, trackFall)
  for (let i = 1; i <= 512 / 8 - 2; i++) {
    y += dy
    v += kamikazeShove(Me, tx, y, -cx, trackFall | afSetSkip)
  }
  return v
}

// uAIAmmoTests.pas:1112
function TestKamikaze(Me: TGear, Targ: TTarget, Level: number, ap: TAttackParams): number {
  const step = 8
  ap.ExplR = 0
  ap.Time = 0
  ap.Power = 1
  if (Level > 2) return BadTurn
  const trackFall = Level === 1 ? afTrackFall : 0
  let x = hwFloat2Float(Me.X)
  let y = hwFloat2Float(Me.Y)
  const d = Math.sqrt((Targ.Point.X - x) ** 2 + (Targ.Point.Y - y) ** 2) // NOSONAR
  let dx = 0
  let dy = step
  if (d < 10) {
    ap.Angle = 2048
  } else {
    const t = step / d
    dx = (Targ.Point.X - x) * t
    dy = (Targ.Point.Y - y) * t
    ap.Angle = DxDy2AttackAnglef(dx, -dy)
  }
  let cx = dx >= 0 ? 0.45 : -0.45
  let valueResult = 0
  for (let i = 1; i <= 512 / step - 2; i++) {
    x += dx
    y += dy
    valueResult += kamikazeShove(Me, x, y, cx, trackFall | afSetSkip)
  }
  const v = d < 10 && dx === 0 ? kamikazeDown(Me, cx, dy, trackFall) : 0
  if (v > valueResult) {
    cx = -cx
    ap.Angle = -2048
    valueResult = v
  }
  const last = kamikazeShove(Me, x, y, cx, trackFall)
  valueResult += last - Math.trunc((KillScore * aiMisc.friendlyfactor) / 100) * 1024
  if (last < 65_536) valueResult += RateExplosion(Me, Math.trunc(x), Math.trunc(y), 30)
  return valueResult
}

// uAIAmmoTests.pas:1333 drop the fake cake to the ground, walk it, keep the best explosion spot
function checkCakeWalk(Me: TGear, Gear: TGear, ap: TAttackParams): void {
  while (!TestColl(hwRound(Gear.X), hwRound(Gear.Y), 6) && Gear.Y.Round < landState.LAND_HEIGHT)
    Gear.Y = hwAdd(Gear.Y, _1)
  for (let i = 0; i <= 2040; i++) {
    cakeStep(Gear)
    const v = RateExplosion(Me, hwRound(Gear.X), hwRound(Gear.Y), cakeDmg * 2, afTrackFall)
    if (v > ap.Power) {
      ap.ExplX = hwRound(Gear.X)
      ap.ExplY = hwRound(Gear.Y)
      ap.Power = v
    }
  }
}

// uAIAmmoTests.pas:1353
function TestCake(Me: TGear, _Targ: TTarget, Level: number, ap: TAttackParams): number {
  if (Level > 2) return BadTurn
  ap.ExplR = 0
  ap.Time = 0
  ap.Power = BadTurn // max score of checkCakeWalk
  const cake = new TGear()
  cake.Radius = 7
  cake.CollisionMask = lfNotCurHogCrate
  cake.Hedgehog = Me.Hedgehog
  cake.Kind = TGearType.gtCake
  // left
  cake.Angle = 3
  cake.dX = hw(true, 0, 0)
  cake.dY = _0
  cake.X = hwSub(Me.X, _3)
  cake.Y = Me.Y
  checkCakeWalk(Me, cake, ap)
  const v1 = ap.Power
  // right
  cake.Angle = 1
  cake.dX = _0
  cake.X = hwAdd(Me.X, _3)
  cake.Y = Me.Y
  checkCakeWalk(Me, cake, ap)
  const v2 = ap.Power
  ap.Power = 1
  ap.Angle = v2 > v1 ? 1 : -1
  const valueResult = Math.max(v1, v2) // v2 > v1 picks v2, else v1
  return valueResult <= 0 ? BadTurn : valueResult
}

// uAIAmmoTests.pas:72 AmmoTests: ammo → test + flags; missing entries = Pascal `proc: nil`.
// Shared tests, registered together with
// the weapon's attack case (else the bot selects a dead weapon):
// Pascal leaves amTeleport (TestTeleport
// always returns BadTurn, commented out) and amMineStrike at `proc: nil`: not registered here either.
export const AmmoTests: Partial<Record<TAmmoType, TAmmoTest>> = {
  [TAmmoType.amGrenade]: { proc: TestGrenade, flags: 0 },
  [TAmmoType.amBee]: { proc: TestBee, flags: amtest_Rare },
  [TAmmoType.amKamikaze]: { proc: TestKamikaze, flags: 0 },
  [TAmmoType.amClusterBomb]: { proc: TestClusterBomb, flags: 0 },
  [TAmmoType.amWatermelon]: { proc: TestWatermelon, flags: 0 },
  [TAmmoType.amGasBomb]: { proc: TestGrenade, flags: 0 },
  [TAmmoType.amSMine]: { proc: TestGrenade, flags: 0 },
  [TAmmoType.amMortar]: { proc: TestMortar, flags: 0 },
  [TAmmoType.amShotgun]: { proc: TestShotgun, flags: 0 },
  [TAmmoType.amDEagle]: { proc: TestDesertEagle, flags: amtest_MultipleAttacks },
  [TAmmoType.amSineGun]: { proc: TestShotgun, flags: 0 },
  [TAmmoType.amMinigun]: { proc: TestShotgun, flags: 0 },
  [TAmmoType.amSniperRifle]: { proc: TestSniperRifle, flags: 0 },
  [TAmmoType.amBaseballBat]: { proc: TestBaseballBat, flags: amtest_NoTarget },
  [TAmmoType.amFirePunch]: { proc: TestFirePunch, flags: amtest_NoTarget },
  [TAmmoType.amWhip]: { proc: TestWhip, flags: amtest_NoTarget },
  [TAmmoType.amHammer]: { proc: TestHammer, flags: amtest_NoTarget },
  [TAmmoType.amDynamite]: { proc: TestDynamite, flags: amtest_NoTarget },
  [TAmmoType.amAirAttack]: { proc: TestAirAttack, flags: amtest_Rare },
  [TAmmoType.amBazooka]: { proc: TestBazooka, flags: 0 },
  [TAmmoType.amDrill]: { proc: TestDrillRocket, flags: 0 },
  [TAmmoType.amMolotov]: { proc: TestMolotov, flags: 0 },
  [TAmmoType.amCake]: { proc: TestCake, flags: amtest_Rare | amtest_NoTarget },
}

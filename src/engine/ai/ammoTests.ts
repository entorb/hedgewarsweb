// Port of uAIAmmoTests.pas: per-weapon attack tests. Each test simulates shots at one target with
// Pascal `real` math against Land and rates the outcome (uAIMisc Rate*). Unsynced randomness only.
import { cBombsSpeed, cMaxAngle, cMaxPower, gfSolidLand } from "../consts.ts"
import { hwFloat2Float, hwRound, hwSign } from "../fixed.ts"
import type { TGear } from "../gears/gear.ts"
import { landState } from "../land/land.ts"
import { TAmmoType, TGearType, TWorldEdge } from "../types.ts"
import { vars } from "../variables.ts"
import {
  AIrndOffset,
  AIrndSign,
  afErasesLand,
  afSetSkip,
  afTrackFall,
  BadTurn,
  CheckWrap,
  RateExplosion,
  RateShotgun,
  RateShove,
  random,
  TestColl,
  TestCollExcludingMe,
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
    if (!(r > 1)) {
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
function flyBomb(Me: TGear, f: Flight, wrap: boolean): void {
  do {
    if (wrap) f.x = CheckWrap(f.x)
    f.x += f.dX
    f.y += f.dY
    f.dY += vars.cGravityf
    f.t--
  } while (!(collides(Me, Math.trunc(f.x), Math.trunc(f.y), 5) || f.t === 0))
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
  } while (!(TestTime > 4500 - Level * 512))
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
  const t = 2 / Math.sqrt((Targ.Point.X - x) ** 2 + (Targ.Point.Y - y) ** 2)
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

// uAIAmmoTests.pas:72 AmmoTests: ammo → test + flags; missing entries = Pascal `proc: nil`.
// Not ported yet (Pascal test, flags): amBee TestBee (Rare), amWhip TestWhip (NoTarget), amKamikaze TestKamikaze, amCake TestCake (Rare |
// NoTarget), amWatermelon TestWatermelon, amDrill TestDrillRocket, amSniperRifle TestSniperRifle,
// amMolotov TestMolotov, amHammer TestHammer (NoTarget). Shared tests, registered together with
// the weapon's attack case (else the bot selects a dead weapon): amGasBomb/amSMine TestGrenade,
// amSineGun/amMinigun TestShotgun. Pascal leaves amTeleport (TestTeleport
// always returns BadTurn, commented out) and amMineStrike at `proc: nil`: not registered here either.
export const AmmoTests: Partial<Record<TAmmoType, TAmmoTest>> = {
  [TAmmoType.amGrenade]: { proc: TestGrenade, flags: 0 },
  [TAmmoType.amClusterBomb]: { proc: TestClusterBomb, flags: 0 },
  [TAmmoType.amMortar]: { proc: TestMortar, flags: 0 },
  [TAmmoType.amShotgun]: { proc: TestShotgun, flags: 0 },
  [TAmmoType.amDEagle]: { proc: TestDesertEagle, flags: amtest_MultipleAttacks },
  [TAmmoType.amBaseballBat]: { proc: TestBaseballBat, flags: amtest_NoTarget },
  [TAmmoType.amFirePunch]: { proc: TestFirePunch, flags: amtest_NoTarget },
  [TAmmoType.amDynamite]: { proc: TestDynamite, flags: amtest_NoTarget },
  [TAmmoType.amAirAttack]: { proc: TestAirAttack, flags: amtest_Rare },
  [TAmmoType.amBazooka]: { proc: TestBazooka, flags: 0 },
}

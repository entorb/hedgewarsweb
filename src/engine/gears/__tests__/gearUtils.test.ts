// uGearsUtils.pas damage/resurrect/shove/water helpers and uGearsHedgehog.pas:1530 CheckIce.
// Expected values derived from the Pascal routines (see comments per case).
import { beforeEach, describe, expect, it } from "vitest"
import { curGear, GROUND, setupGame, waitTurn } from "../../../testing/scenario.ts"
import { AddCI, CalcSlopeBelowGear, DeleteCI } from "../../collisions.ts"
import {
  gfInvulnerable,
  gfKarma,
  gmLeft,
  gstHHJumping,
  gstMoving,
  gstNotKickable,
  gstSubmersible,
  gstWait,
  gstWinner,
  lfBasic,
  lfIce,
} from "../../consts.ts"
import { hw, hwAdd, hwMul, hwRound, int2hwFloat } from "../../fixed.ts"
import { _0, _256 } from "../../fixedConsts.ts"
import { landState } from "../../land/land.ts"
import { TDamageSource, TGearType, THogEffect, TVisualGearType, TWorldEdge } from "../../types.ts"
import { vars } from "../../variables.ts"
import { VisualGears } from "../../visual/visualGears.ts"
import type { TGear, THedgehog } from "../gear.ts"
import { AddGear } from "../list.ts"
import { AmmoShove, ApplyDamage, CheckGearDrowning, CheckIce, ResurrectHedgehog } from "../utils.ts"

const HALF = 0x80_00_00_00
const raw = (f: { isNegative: boolean; Round: number; Frac: number }) => [
  f.isNegative,
  f.Round,
  f.Frac,
]

const cur = (): THedgehog => vars.CurrentHedgehog as THedgehog
const enemy = (): TGear => {
  const t = vars.TeamsArray.find((x) => x.Clan !== cur().Team.Clan)
  return t?.Hedgehogs.find((h) => h.Gear)?.Gear as TGear
}
const mate = (): TGear => cur().Team.Hedgehogs.find((h) => h.Gear && h !== cur())?.Gear as TGear

const fresh = (seed: string, paint?: (x: number, y: number) => number): void => {
  setupGame(seed, 45, paint)
  waitTurn()
}

// blowtorch-kind ammo gear owned by `hh` at (x, y), never stepped
const ammoAt = (hh: THedgehog, x: number, y: number, radius = 5): TGear => {
  const a = AddGear(x, y, TGearType.gtBlowTorch, 0, _0, _0, 0)
  a.Hedgehog = hh
  a.Radius = radius
  return a
}

describe("applyAttackerEffects (via ApplyDamage, uGearsUtils.pas:296)", () => {
  beforeEach(() => fresh("vamp"))

  it("vampirism heals hwRound(tmpDmg * _0_8), tmpDmg clamped to remaining health", () => {
    vars.cVampiric = true
    const e = enemy()
    ApplyDamage(e, cur(), 30, TDamageSource.dsShove)
    // 30 * 3435973837 / 2^32 = 24.00000001 -> 24
    expect(curGear().Health).toBe(124)
    e.Health = 10
    e.Damage = 5
    ApplyDamage(e, cur(), 30, TDamageSource.dsShove)
    // tmpDmg = min(30, 10 - 5) = 5 -> 5 * _0_8 = 4.0000000002 -> 4
    expect(curGear().Health).toBe(128)
  })

  it("no vampirism below 1 hp heal, on self damage or without remaining health", () => {
    vars.cVampiric = true
    const e = enemy()
    ApplyDamage(e, cur(), 1, TDamageSource.dsShove) // 0.8 -> 0
    ApplyDamage(curGear(), cur(), 20, TDamageSource.dsShove)
    e.Damage = e.Health
    ApplyDamage(e, cur(), 20, TDamageSource.dsShove)
    expect(curGear().Health).toBe(100)
  })

  it("karma adds tmpDmg to the attacker's Karma unless invulnerable", () => {
    landState.GameFlags |= gfKarma
    const e = enemy()
    e.Damage = 90
    ApplyDamage(e, cur(), 25, TDamageSource.dsShove)
    expect(curGear().Karma).toBe(10)
    expect(curGear().LastDamage).toBe(cur())
    cur().Effects[THogEffect.heInvulnerable] = 1
    e.Damage = 0
    ApplyDamage(e, cur(), 25, TDamageSource.dsShove)
    cur().Effects[THogEffect.heInvulnerable] = 0
    landState.GameFlags |= gfInvulnerable
    ApplyDamage(e, cur(), 25, TDamageSource.dsShove)
    expect(curGear().Karma).toBe(10)
  })
})

describe("ResurrectHedgehog (uGearsUtils.pas:811)", () => {
  beforeEach(() => fresh("resurrect"))

  it("resets health, speed, poison, sets gstWait and counts an AI kill", () => {
    const e = enemy()
    e.Damage = 50
    e.Health = 30
    e.dX = hw(true, 0, HALF)
    e.dY = hw(false, 1, 0)
    ;(e.Hedgehog as THedgehog).Effects[THogEffect.hePoisoned] = 5
    vars.AttackBar = 3
    const g = ResurrectHedgehog(e)
    expect(g).toBe(e)
    expect([e.Health, e.Damage, e.State, vars.AttackBar]).toEqual([100, 0, gstWait, 0])
    expect([raw(e.dX), raw(e.dY)]).toEqual([raw(_0), raw(_0)])
    expect((e.Hedgehog as THedgehog).Effects[THogEffect.hePoisoned]).toBe(0)
    expect(cur().Team.stats.AIKills).toBe(1)
  })

  it("resurrectable current hog reviving its own clan: no AI kill", () => {
    cur().Effects[THogEffect.heResurrectable] = 1
    ResurrectHedgehog(mate())
    expect(cur().Team.stats.AIKills).toBe(0)
    ResurrectHedgehog(enemy())
    expect(cur().Team.stats.AIKills).toBe(1)
  })
})

describe("AmmoShove damage and dodging hog (uGearsUtils.pas:1359, 1404)", () => {
  beforeEach(() => fresh("shove"))

  // ModifyDamage(20) = hwRound(_1 * 20 * _1 * 100 * _0_01) = 20
  it("damages a hog, invulnerable hog gets gstWinner instead", () => {
    const e = enemy()
    AmmoShove(ammoAt(cur(), hwRound(e.X), hwRound(e.Y)), 20, 0)
    expect(e.Damage).toBe(20)
    const e2 = vars.TeamsArray.find((t) => t.Clan === e.Hedgehog?.Team.Clan)?.Hedgehogs.find(
      (h) => h.Gear && h.Gear !== e,
    )?.Gear as TGear
    ;(e2.Hedgehog as THedgehog).Effects[THogEffect.heInvulnerable] = 1
    AmmoShove(ammoAt(cur(), hwRound(e2.X), hwRound(e2.Y)), 20, 0)
    expect(e2.Damage).toBe(0)
    expect(e2.State & gstWinner).not.toBe(0)
  })

  it("air mine gets Tag 1 and FlightTime 5000", () => {
    const m = AddGear(300, 200, TGearType.gtAirMine, 0, _0, _0, 0)
    AddCI(m)
    AmmoShove(ammoAt(cur(), 300, 200), 20, 0)
    expect([m.Damage, m.Tag, m.FlightTime]).toEqual([20, 1, 5000])
  })

  it("blowtorch on explosives: extra tmpDmg * 100 and owner loses gstNotKickable", () => {
    const x = AddGear(300, 200, TGearType.gtExplosives, 0, _0, _0, 0)
    AddCI(x)
    curGear().State |= gstNotKickable
    AmmoShove(ammoAt(cur(), 300, 200), 20, 0)
    expect(x.Damage).toBe(20 + 2000)
    expect(curGear().State & gstNotKickable).toBe(0)
  })

  it("roping hog outside the collision index is hit within cHHRadius + Radius", () => {
    const g = curGear()
    vars.CurAmmoGear = AddGear(hwRound(g.X), 100, TGearType.gtRope, 0, _0, _0, 0)
    DeleteCI(g)
    const by = enemy().Hedgehog as THedgehog
    // 9 + 5 = 14: dx 15 misses, dx 14 hits (sqr sum <= sqr radius)
    AmmoShove(ammoAt(by, hwRound(g.X) + 15, hwRound(g.Y)), 20, 0)
    expect(g.Damage).toBe(0)
    AmmoShove(ammoAt(by, hwRound(g.X) + 14, hwRound(g.Y)), 20, 0)
    expect(g.Damage).toBe(20)
  })
})

describe("submersibleImpact (via CheckGearDrowning, uGearsUtils.pas:773)", () => {
  beforeEach(() => fresh("water"))

  const splashes = (): number =>
    VisualGears.filter((v) => v.Kind === TVisualGearType.vgtSplash).length

  // radius 10, water line 512: dist2Water = 512 - (Y + 10); impact band -5..-1
  const diver = (x: number, y: number): TGear => {
    const g = AddGear(x, y, TGearType.gtGrenade, gstSubmersible, _0, _0, 0)
    g.Radius = 10
    return g
  }

  it("vertical: splash only if last tick was >= Radius above water and moving down", () => {
    landState.cWaterLine = 512
    const g = diver(300, 503) // dist2Water -1
    g.dY = hw(false, 0, HALF) // last Y 502.5 -> 502, |512 - 502| = 10 >= 10
    let n = splashes()
    expect(CheckGearDrowning(g)).toBe(false)
    expect(splashes()).toBe(n + 1)
    n = splashes()
    g.dY = _0 // last Y 503: 9 < 10
    CheckGearDrowning(g)
    g.dY = hw(true, 2, 0) // moving up
    CheckGearDrowning(g)
    g.Y = int2hwFloat(497) // dist2Water 5 >= 0: not in water
    g.dY = hw(false, 2, 0)
    CheckGearDrowning(g)
    expect(splashes()).toBe(n)
  })

  it("weSea left edge: splash only when moving left from >= Radius away", () => {
    landState.WorldEdge = TWorldEdge.weSea
    landState.leftX = 100
    landState.rightX = 900
    landState.cWaterLine = 2000
    const g = diver(109, 300) // dist2Water = 109 - 10 - 100 = -1
    g.dX = hw(false, 2, 0) // moving right: no impact
    let n = splashes()
    CheckGearDrowning(g)
    expect(splashes()).toBe(n)
    g.dX = hw(true, 2, 0) // last X 111: |111 - 100| = 11 >= 10
    n = splashes()
    CheckGearDrowning(g)
    expect(splashes()).toBe(n + 1)
  })
})

describe("CheckIce (uGearsHedgehog.pas:1530)", () => {
  // all land is ice; slope 1:2 rising to the right from x 300
  const groundY = (x: number): number => (x < 300 ? GROUND : GROUND - Math.trunc((x - 300) / 2))
  const icy = (x: number, y: number): number => (y >= groundY(x) ? lfBasic | lfIce : 0)

  const standAt = (x: number): TGear => {
    const g = curGear()
    DeleteCI(g)
    g.X = int2hwFloat(x)
    g.Y = int2hwFloat(groundY(x) - g.Radius - 1)
    g.dX = _0
    g.dY = _0
    g.State &= ~(gstMoving | gstHHJumping) // else the jumping case masks the later blockers
    g.Message = 0
    vars.TurnClockActive = true // still false right after waitTurn()
    return g
  }

  beforeEach(() => fresh("ice", icy))

  it("slope below threshold (flat ice) leaves dX", () => {
    const g = standAt(150)
    CheckIce(g)
    expect(raw(g.dX)).toEqual(raw(_0))
    expect(g.State & gstMoving).toBe(0)
  })

  it("steep ice: dX += slope * cGravity * 256 and gstMoving", () => {
    const g = standAt(400)
    const slope = CalcSlopeBelowGear(g)
    expect(slope.Round > 0 || slope.Frac > 730_144_440).toBe(true)
    CheckIce(g)
    expect(raw(g.dX)).toEqual(raw(hwAdd(_0, hwMul(hwMul(slope, vars.cGravity), _256))))
    expect(g.State & gstMoving).not.toBe(0)
  })

  it("no slide while moving keys, jumping, rising, frozen or clock stopped", () => {
    const blockers: ((g: TGear) => void)[] = [
      (g) => {
        g.Message = gmLeft
      },
      (g) => {
        g.State |= gstHHJumping
      },
      (g) => {
        g.dY = hw(true, 0, 1)
      },
      (g) => {
        ;(g.Hedgehog as THedgehog).Effects[THogEffect.heFrozen] = 200
      },
      () => {
        vars.TurnClockActive = false
      },
    ]
    for (const block of blockers) {
      const g = standAt(400)
      block(g)
      CheckIce(g)
      expect(raw(g.dX)).toEqual(raw(_0))
      vars.TurnClockActive = true
      ;(g.Hedgehog as THedgehog).Effects[THogEffect.heFrozen] = 0
    }
  })
})

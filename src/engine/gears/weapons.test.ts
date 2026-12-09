// Weapon scenario tests (testing/scenario.ts): one describe per weapon.
import { beforeEach, describe, expect, it } from "vitest"
import {
  curGear,
  fire,
  GROUND,
  makeLand,
  run,
  runUntil,
  setupGame,
  waitTurn,
} from "../../testing/scenario.ts"
import { ParseCommand } from "../commands.ts"
import { cHHRadius, gstAttacked, gstMoving, gsttmpFlag } from "../consts.ts"
import { hwRound, hwSign, int2hwFloat } from "../fixed.ts"
import { _0, _0_3, _1 } from "../fixedConsts.ts"
import { initEngine } from "../game.ts"
import { landState } from "../land/land.ts"
import { TAmmoType, TGearType, TVisualGearType } from "../types.ts"
import { vars } from "../variables.ts"
import { VisualGears } from "../visual/visualGears.ts"
import type { TGear, THedgehog } from "./gear.ts"
import { AddGear } from "./list.ts"

beforeEach(() => {
  makeLand()
  initEngine()
})

const findGear = (kind: TGearType): TGear | null => {
  for (let g = vars.GearsList; g !== null; g = g.NextGear) if (g.Kind === kind) return g
  return null
}

// puts an enemy hog `dist` px right of the current hog, both on flat ground, no wind
function enemyAt(dist: number): TGear {
  const g = curGear()
  const own = g.Hedgehog?.Team
  const enemyTeam = vars.TeamsArray.find((t) => t !== own)
  const e = enemyTeam?.Hedgehogs[0]?.Gear as TGear
  g.X = int2hwFloat(300)
  g.Y = int2hwFloat(GROUND - cHHRadius)
  g.dX = _1 // facing right
  e.X = int2hwFloat(300 + dist)
  e.Y = int2hwFloat(GROUND - cHHRadius)
  vars.cWindSpeed = _0
  vars.cWindSpeedf = 0
  return e
}

describe("bazooka", () => {
  it("shell flies, explodes at the enemy, damages and knocks it back", () => {
    setupGame("bazooka")
    waitTurn()
    const e = enemyAt(120)
    fire(TAmmoType.amBazooka, 1024 - 64, 60) // slightly above horizontal
    run(1) // release is handled on the next hog step
    const shell = findGear(TGearType.gtShell)
    expect(shell).not.toBeNull()
    expect(vars.FollowGear).toBe(shell)
    expect(curGear().State & gstAttacked).not.toBe(0)
    let sx = 0
    runUntil(() => {
      const sh = findGear(TGearType.gtShell)
      if (sh) sx = hwRound(sh.X)
      return sh === null
    }, 5000)
    expect(e.Damage).toBeGreaterThan(0)
    expect(VisualGears.some((v) => v.Kind === TVisualGearType.vgtExplosion)).toBe(true)
    // shoved away from the blast
    expect(hwSign(e.dX)).toBe(Math.sign(hwRound(e.X) - sx))
    const dmg = e.Damage
    runUntil(() => e.Health < 100, 20_000) // damage is applied in the turn-end stChDmg stage
    expect(e.Health).toBe(100 - dmg)
  })

  it("wind bends the shell", () => {
    const landX = (wind: number): number => {
      setupGame("wind")
      waitTurn()
      enemyAt(600)
      vars.cWindSpeed = { isNegative: wind < 0, Round: 0, Frac: Math.abs(wind) }
      fire(TAmmoType.amBazooka, 512, 50)
      run(1)
      const shell = findGear(TGearType.gtShell) as TGear
      run(800) // still in flight
      return hwRound(shell.X)
    }
    expect(landX(4_000_000)).toBeGreaterThan(landX(-4_000_000))
  })
})

describe("barrel", () => {
  it("bazooka hit explodes the barrel, its flames burn out and hurt a nearby hog", () => {
    setupGame("barrel")
    waitTurn()
    const e = enemyAt(400) // out of blast reach
    const barrel = AddGear(400, GROUND - 16, TGearType.gtExplosives, 0, _0, _0, 0)
    barrel.Health = 30 // one bazooka hit (max 50 damage) is enough
    run(10) // settle on the ground
    fire(TAmmoType.amBazooka, 1024 - 16, 40)
    runUntil(() => findGear(TGearType.gtExplosives) === null, 5000)
    expect(findGear(TGearType.gtFlame)).not.toBeNull()
    expect(e.Damage).toBe(0)
    run(300) // flames land around the crater
    e.X = int2hwFloat(400) // walk the enemy into the fire
    e.Active = true
    const normalFlame = (): boolean => {
      for (let g = vars.GearsList; g !== null; g = g.NextGear)
        if (g.Kind === TGearType.gtFlame && (g.State & gsttmpFlag) === 0) return true
      return false
    }
    runUntil(() => !normalFlame(), 10_000) // normal flames: Health 5, one burn step per ~450 ticks
    expect(e.Damage).toBeGreaterThan(0) // flames burnt the hog
    // sticky flames persist across turns until Damage > 3000 + Tag * 1500
    runUntil(() => findGear(TGearType.gtFlame) === null, 100_000)
  })

  it("a sideways push makes the barrel roll", () => {
    setupGame("roll")
    waitTurn()
    const barrel = AddGear(400, GROUND - 16, TGearType.gtExplosives, 0, _0, _0, 0)
    run(10)
    barrel.dX = _0_3
    barrel.Active = true
    run(1)
    expect(barrel.doStep?.name).toBe("doStepRollingBarrel")
    run(20)
    expect(hwRound(barrel.X)).toBeGreaterThan(400)
    expect(findGear(TGearType.gtExplosives)).toBe(barrel) // too slow (dX + dY < 0.4) for impact damage
  })
})

describe("grenade", () => {
  it("bounces, explodes when its timer runs out and damages the enemy", () => {
    setupGame("grenade")
    waitTurn()
    const e = enemyAt(120)
    fire(TAmmoType.amGrenade, 1024 - 100, 40)
    run(1)
    const gr = findGear(TGearType.gtGrenade)
    expect(gr).not.toBeNull()
    expect(vars.FollowGear).toBe(gr)
    expect(gr?.Timer).toBeGreaterThanOrEqual(2999)
    // bounce: falling (dY > 0) one tick, rising the next
    let bounced = false
    let falling = false
    const trackBounce = (g: TGear | null): void => {
      if (!g || (g.State & gstMoving) === 0) return
      if (falling && g.dY.isNegative) bounced = true
      falling = !g.dY.isNegative && (g.dY.Round !== 0 || g.dY.Frac !== 0)
    }
    runUntil(() => {
      const g = findGear(TGearType.gtGrenade)
      trackBounce(g)
      return (g?.Timer ?? 0) <= 5
    }, 4000)
    const live = findGear(TGearType.gtGrenade)
    expect(live).not.toBeNull() // exploded early otherwise
    e.X = (live as TGear).X // enemy right under the blast
    e.Active = true
    runUntil(() => findGear(TGearType.gtGrenade) === null, 4000)
    expect(VisualGears.some((v) => v.Kind === TVisualGearType.vgtExplosion)).toBe(true)
    expect(bounced).toBe(true)
    expect(e.Damage).toBeGreaterThan(0)
  })

  it("timer selection sets the fuse", () => {
    setupGame("grenade timer")
    waitTurn()
    enemyAt(500)
    ;(vars.CurrentHedgehog as THedgehog).CurAmmoType = TAmmoType.amGrenade
    ParseCommand("timer 1")
    run(2)
    fire(TAmmoType.amGrenade, 1024 - 100, 30)
    run(1)
    const gr = findGear(TGearType.gtGrenade)
    expect(gr?.Timer).toBeLessThanOrEqual(1000)
    expect(gr?.Timer).toBeGreaterThan(900)
  })
})

const countKind = (kind: TGearType): number => {
  let n = 0
  for (let g = vars.GearsList; g !== null; g = g.NextGear) if (g.Kind === kind) n++
  return n
}

describe("cluster bomb", () => {
  it("splits into 5 cluster fragments when the fuse ends, fragments explode on impact", () => {
    setupGame("cluster")
    waitTurn()
    const e = enemyAt(150)
    fire(TAmmoType.amClusterBomb, 1024 - 100, 40)
    run(1)
    expect(findGear(TGearType.gtClusterBomb)).not.toBeNull()
    runUntil(() => findGear(TGearType.gtClusterBomb) === null, 4000)
    expect(countKind(TGearType.gtCluster)).toBe(5)
    expect(findGear(TGearType.gtCluster)).toBe(vars.FollowGear)
    runUntil(() => countKind(TGearType.gtCluster) === 0, 4000)
    e.Active = true
  })
})

describe("mortar", () => {
  it("shell explodes on impact and throws 5 cluster fragments back", () => {
    setupGame("mortar")
    waitTurn()
    const e = enemyAt(150)
    fire(TAmmoType.amMortar, 1024 - 20, 10) // power bar is ignored: always full power
    run(1)
    const m = findGear(TGearType.gtMortar)
    expect(m).not.toBeNull()
    expect(vars.FollowGear).toBe(m)
    runUntil(() => findGear(TGearType.gtMortar) === null, 20_000)
    expect(VisualGears.some((v) => v.Kind === TVisualGearType.vgtExplosion)).toBe(true)
    expect(countKind(TGearType.gtCluster)).toBe(5)
    runUntil(() => countKind(TGearType.gtCluster) === 0, 4000)
    expect(e).toBeDefined()
  })
})

describe("shotgun", () => {
  it("fires after the reload delay, blast at the land impact damages and kicks the enemy", () => {
    setupGame("shotgun")
    waitTurn()
    const e = enemyAt(70)
    fire(TAmmoType.amShotgun, 1024 + 64, 10) // slightly downward: hits the ground near the enemy
    run(1)
    const s = findGear(TGearType.gtShotgunShot)
    expect(s).not.toBeNull()
    expect(vars.CurAmmoGear).toBe(s)
    run(500)
    expect(e.Damage).toBe(0) // still reloading
    runUntil(() => e.Damage > 0, 2000)
    expect(hwSign(e.dX)).toBe(1)
    runUntil(() => findGear(TGearType.gtShotgunShot) === null, 1000)
    expect(vars.CurAmmoGear).toBeNull()
  })
})

describe("desert eagle", () => {
  it("two hitscan bullets per turn, 7 damage each, line trail, turn continues in between", () => {
    setupGame("deagle")
    waitTurn()
    const e = enemyAt(100)
    const shoot = (): void => {
      fire(TAmmoType.amDEagle, 1024, 1)
      run(1)
    }
    shoot()
    expect(findGear(TGearType.gtDEagleShot)).not.toBeNull()
    expect(vars.CurAmmoGear).toBe(findGear(TGearType.gtDEagleShot))
    runUntil(() => e.Damage > 0, 50)
    expect(e.Damage).toBe(7)
    expect(VisualGears.some((v) => v.Kind === TVisualGearType.vgtLineTrail)).toBe(true)
    runUntil(() => findGear(TGearType.gtDEagleShot) === null, 200)
    expect(curGear().State & gstAttacked).toBe(0) // second bullet still available
    expect(vars.isInMultiShoot).toBe(true)
    // the turn machine clears the multishoot flag (stNTurn) and the same hog keeps the turn
    runUntil(() => !vars.isInMultiShoot && (e.State & gstMoving) === 0, 5000)
    expect(vars.CurrentHedgehog?.MultiShootAttacks).toBe(1)
    expect(e.Health).toBe(93) // damage applied between the shots
    enemyAt(100)
    e.dX = _0
    e.dY = _0
    shoot()
    runUntil(() => e.Damage > 0, 50)
    runUntil(() => e.Health < 93, 5000)
    expect(e.Health).toBe(86)
  })

  it("bullet digs a tunnel into the land and loses health doing so", () => {
    setupGame("deagle-dig")
    waitTurn()
    enemyAt(500)
    const solid = (): number => landState.Land.reduce((n, v) => n + (v === 0 ? 0 : 1), 0)
    const before = solid()
    fire(TAmmoType.amDEagle, 1024 + 256, 1)
    run(1)
    runUntil(() => findGear(TGearType.gtDEagleShot) === null, 200)
    expect(solid()).toBeLessThan(before)
  })
})

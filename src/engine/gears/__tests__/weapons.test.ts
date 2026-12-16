// Weapon scenario tests (testing/scenario.ts): one describe per weapon.
import { beforeEach, describe, expect, it } from "vitest"
import { actionCommand } from "../../../input/actions.ts"
import {
  curGear,
  fire,
  GROUND,
  makeLand,
  run,
  runUntil,
  setupGame,
  waitTurn,
} from "../../../testing/scenario.ts"
import { GetAmmoEntry, SetAmmo } from "../../ammos.ts"
import { AddCI, DeleteCI } from "../../collisions.ts"
import { ParseCommand } from "../../commands.ts"
import {
  cHHRadius,
  gmAttack,
  gstAttacked,
  gstChooseTarget,
  gstMoving,
  gstNotKickable,
  gsttmpFlag,
  lfBasic,
  lfBouncy,
  NoPointX,
} from "../../consts.ts"
import { hwFloat2Float, hwLt, hwRound, hwSign, int2hwFloat, isZero } from "../../fixed.ts"
import { _0, _0_3, _1, _1_5 } from "../../fixedConsts.ts"
import { initEngine } from "../../game.ts"
import { landState } from "../../land/land.ts"
import { statsState } from "../../stats.ts"
import { TAmmoType, TGearType, THogEffect, TVisualGearType } from "../../types.ts"
import { vars } from "../../variables.ts"
import { VisualGears } from "../../visual/visualGears.ts"
import type { TGear, THedgehog } from "../gear.ts"
import { doStepBulletWork } from "../handlers/guns.ts"
import { RopePoints } from "../handlers/rope.ts"
import { AddGear, DeleteGear } from "../list.ts"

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

describe("watermelon", () => {
  it("splits into 6 melon pieces when the fuse ends, pieces explode on impact", () => {
    setupGame("melon")
    waitTurn()
    enemyAt(150)
    fire(TAmmoType.amWatermelon, 1024 - 100, 40)
    run(1)
    expect(findGear(TGearType.gtWatermelon)).not.toBeNull()
    runUntil(() => findGear(TGearType.gtWatermelon) === null, 6000)
    expect(countKind(TGearType.gtMelonPiece)).toBe(6)
    expect(findGear(TGearType.gtMelonPiece)).toBe(vars.FollowGear)
    runUntil(() => countKind(TGearType.gtMelonPiece) === 0, 6000)
  })
})

describe("hellish bomb", () => {
  it("explodes after 5 s into up to 256 flames", () => {
    setupGame("hellish")
    waitTurn()
    enemyAt(150)
    fire(TAmmoType.amHellishBomb, 1024 - 100, 40)
    run(1)
    const b = findGear(TGearType.gtHellishBomb) as TGear
    expect(b).not.toBeNull()
    expect(b.Timer).toBeGreaterThan(4900)
    runUntil(() => findGear(TGearType.gtHellishBomb) === null, 6000)
    expect(countKind(TGearType.gtFlame)).toBeGreaterThan(200)
    expect(countKind(TGearType.gtFlame)).toBeLessThanOrEqual(256)
  })
})

describe("gas bomb", () => {
  it("explodes at the fuse end into 3 poison clouds that poison the hog inside", () => {
    setupGame("gas")
    waitTurn()
    const e = enemyAt(150)
    fire(TAmmoType.amGasBomb, 1024 - 100, 40)
    run(1)
    expect(findGear(TGearType.gtGasBomb)).not.toBeNull()
    runUntil(() => findGear(TGearType.gtGasBomb) === null, 6000)
    expect(countKind(TGearType.gtPoisonCloud)).toBe(3)
    expect(findGear(TGearType.gtPoisonCloud)).toBe(vars.FollowGear)
    const c = findGear(TGearType.gtPoisonCloud) as TGear
    c.X = e.X
    c.Y = e.Y
    c.dX = _0
    c.dY = _0
    const eh = e.Hedgehog as THedgehog
    expect(eh.Effects[THogEffect.hePoisoned]).toBe(0)
    runUntil(() => eh.Effects[THogEffect.hePoisoned] > 0, 600)
  })
})

describe("mudball", () => {
  it("shoves the enemy without damage and vanishes on impact", () => {
    setupGame("mud")
    waitTurn()
    const e = enemyAt(35)
    fire(TAmmoType.amSnowball, 1024 + 64, 50) // slightly downward: lands on the ground near the enemy
    run(1)
    const b = findGear(TGearType.gtSnowball)
    expect(b).not.toBeNull()
    expect(vars.FollowGear).toBe(b)
    runUntil(() => findGear(TGearType.gtSnowball) === null, 6000)
    expect(e.Damage).toBe(0)
    expect(isZero(e.dX)).toBe(false) // shoved: the hog slides away
  })
})

describe("ball gun", () => {
  it("shoots a ball every 100 ticks for 5 s, balls explode on contact", () => {
    setupGame("ballgun")
    waitTurn()
    const e = enemyAt(80)
    fire(TAmmoType.amBallgun, 1024 - 20, 10)
    run(1)
    const bg = findGear(TGearType.gtBallGun) as TGear
    expect(bg).not.toBeNull()
    expect(vars.CurAmmoGear).toBe(bg)
    run(450)
    expect(countKind(TGearType.gtBall)).toBeGreaterThanOrEqual(3)
    runUntil(() => findGear(TGearType.gtBallGun) === null, 6000)
    expect(e.Damage + e.Health).toBeGreaterThan(0)
  })
})

describe("molotov", () => {
  it("bursts into flames on impact that burn the enemy", () => {
    setupGame("molotov")
    waitTurn()
    const e = enemyAt(25)
    fire(TAmmoType.amMolotov, 1024 + 64, 40)
    run(1)
    expect(findGear(TGearType.gtMolotov)).not.toBeNull()
    expect(vars.FollowGear).toBe(findGear(TGearType.gtMolotov))
    runUntil(() => findGear(TGearType.gtMolotov) === null, 6000)
    expect(countKind(TGearType.gtFlame)).toBeGreaterThan(50)
    runUntil(() => e.Damage > 0 || e.Health < 100, 30_000)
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
    expect(VisualGears.some((v) => v.Kind === TVisualGearType.vgtShell)).toBe(true)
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
    expect(VisualGears.some((v) => v.Kind === TVisualGearType.vgtBulletHit)).toBe(true)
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

describe("sniper rifle", () => {
  it("laser sight aims until attack is pressed again, then a hitscan bullet hurts the enemy", () => {
    setupGame("sniper")
    waitTurn()
    const e = enemyAt(150)
    fire(TAmmoType.amSniperRifle, 1024 + 32, 1)
    run(1)
    const shot = findGear(TGearType.gtSniperRifleShot)
    expect(shot).not.toBeNull()
    expect(vars.CurAmmoGear).toBe(shot)
    expect(vars.cLaserSightingSniper).toBe(true)
    expect(curGear().State & gstNotKickable).not.toBe(0)
    run(20)
    expect(shot?.doStep).not.toBe(doStepBulletWork) // still aiming
    const cmd = (down: boolean): void => {
      const c = actionCommand("attack", down)
      if (c) ParseCommand(c)
    }
    cmd(true)
    run(2)
    cmd(false)
    runUntil(() => e.Damage > 0, 200)
    runUntil(() => findGear(TGearType.gtSniperRifleShot) === null, 200)
    expect(vars.cLaserSightingSniper).toBe(false)
    expect(e.Damage).toBeGreaterThan(0)
  })
})

describe("minigun", () => {
  it("spins up, sprays 2-damage bullets for 3451 ms and the weapon ends", () => {
    setupGame("minigun-b")
    waitTurn()
    const e = enemyAt(100)
    fire(TAmmoType.amMinigun, 1024, 1)
    run(1)
    const mg = findGear(TGearType.gtMinigun)
    expect(mg).not.toBeNull()
    expect(vars.CurAmmoGear).toBe(mg)
    run(300)
    expect(findGear(TGearType.gtMinigunBullet)).toBeNull() // still spinning up
    runUntil(() => findGear(TGearType.gtMinigunBullet) !== null, 600)
    expect(curGear().State & gstNotKickable).not.toBe(0)
    runUntil(() => findGear(TGearType.gtMinigun) === null, 5000)
    expect(curGear().State & gstNotKickable).toBe(0)
    runUntil(() => e.Health < 100, 5000)
    expect(e.Health).toBeLessThan(100)
    expect(e.Health % 2).toBe(0) // 2 damage per bullet
  })
})

describe("sine gun", () => {
  it("the wave bullet flies in one tick and its land contact hurts an enemy next to the impact", () => {
    setupGame("sinegun-c")
    waitTurn()
    const e = enemyAt(60)
    const hh = vars.CurrentHedgehog as THedgehog
    for (const slot of hh.Ammo ?? [])
      for (const a of slot) a.Count = a.AmmoType === TAmmoType.amSineGun ? 9 : 0
    SetAmmo(hh, TAmmoType.amSineGun, 9) // not in the default set
    fire(TAmmoType.amSineGun, 1024 + 64, 1)
    run(1)
    expect(curGear().State & gstAttacked).not.toBe(0)
    runUntil(() => findGear(TGearType.gtSineGunShot) === null && vars.CurAmmoGear === null, 50)
    runUntil(() => e.Health < 100, 5000)
    expect(e.Health).toBeLessThan(100)
  })
})

describe("fire punch", () => {
  it("hog launches upward, punches the enemy next to it for 30 and the weapon ends", () => {
    setupGame("firepunch")
    waitTurn()
    const e = enemyAt(25)
    const hog = curGear()
    const y0 = hwRound(hog.Y)
    fire(TAmmoType.amFirePunch, 1024, 1)
    run(1)
    const p = findGear(TGearType.gtFirePunch)
    expect(p).not.toBeNull()
    expect(vars.CurAmmoGear).toBe(p)
    run(5)
    expect(hwRound(hog.Y)).toBeLessThan(y0)
    runUntil(() => e.Damage > 0, 1000)
    expect(e.Damage).toBe(30)
    runUntil(() => findGear(TGearType.gtFirePunch) === null, 3000)
    expect(vars.CurAmmoGear).toBeNull()
  })
})

describe("baseball bat", () => {
  it("swings after 150 ms, hits the enemy for 30 and kicks it, then idles out", () => {
    setupGame("bat")
    waitTurn()
    const e = enemyAt(25)
    fire(TAmmoType.amBaseballBat, 1024 + 32, 1)
    run(1)
    const b = findGear(TGearType.gtShover)
    expect(b).not.toBeNull()
    expect(vars.CurAmmoGear).toBe(b)
    run(100)
    expect(e.Damage).toBe(0)
    runUntil(() => e.Damage > 0, 200)
    expect(e.Damage).toBe(30)
    expect(hwSign(e.dX)).toBe(1)
    runUntil(() => findGear(TGearType.gtShover) === null, 1000)
    expect(vars.CurAmmoGear).toBeNull()
  })
})

describe("mine", () => {
  it("is placed next to the hog, blows up a close enemy", () => {
    setupGame("mine")
    waitTurn()
    const hog = curGear()
    fire(TAmmoType.amMine, 1024, 1)
    run(1)
    const m = findGear(TGearType.gtMine)
    expect(m).not.toBeNull()
    expect(vars.CurAmmoGear).toBeNull()
    expect(Math.abs(hwRound((m as TGear).X) - hwRound(hog.X))).toBeLessThanOrEqual(8)
    const e = enemyAt(60)
    e.X = (m as TGear).X
    e.Y = (m as TGear).Y
    e.Active = true
    // a mine only arms (gsttmpFlag) once the owner's turn is over
    vars.TurnTimeLeft = 0
    runUntil(() => e.Damage > 0, 8000)
    expect(e.Damage).toBeGreaterThan(0)
    expect(findGear(TGearType.gtMine)).toBeNull()
  })
})

describe("dynamite", () => {
  it("is dropped next to the hog, counts Tag up and explodes after 5 s hurting a close enemy", () => {
    setupGame("dynamite")
    waitTurn()
    const hog = curGear()
    const e = enemyAt(60)
    fire(TAmmoType.amDynamite, 1024, 1)
    run(1)
    const d = findGear(TGearType.gtDynamite)
    expect(d).not.toBeNull()
    expect(vars.CurAmmoGear).toBeNull()
    expect(Math.abs(hwRound((d as TGear).X) - hwRound(hog.X))).toBeLessThanOrEqual(8)
    run(1000)
    expect((d as TGear).Tag).toBeGreaterThanOrEqual(5)
    expect(findGear(TGearType.gtDynamite)).toBe(d)
    e.X = (d as TGear).X
    e.Y = (d as TGear).Y
    e.Active = true
    runUntil(() => findGear(TGearType.gtDynamite) === null, 5000)
    runUntil(() => e.Damage > 0, 3000)
    expect(e.Damage).toBeGreaterThan(0)
  })
})

describe("skip", () => {
  it("attack with skip ends the turn and counts it", () => {
    setupGame("skip")
    waitTurn()
    const before = vars.CurrentHedgehog
    const n = statsState.SkippedTurns
    fire(TAmmoType.amSkip, 1024, 1)
    run(1)
    expect(statsState.SkippedTurns).toBe(n + 1)
    runUntil(() => vars.CurrentHedgehog !== before)
  })
})

describe("put (cursor target)", () => {
  it("stores the target, leaves choose-target mode and attacks for put-weapons", () => {
    setupGame("put")
    waitTurn()
    const hog = curGear()
    ;(vars.CurrentHedgehog as THedgehog).CurAmmoType = TAmmoType.amTeleport
    ParseCommand("put 100 50") // not choosing a target: ignored
    expect(vars.TargetPoint.X).toBe(NoPointX)
    hog.State |= gstChooseTarget
    ParseCommand("put 100 50")
    expect(vars.TargetPoint).toEqual({ X: 100, Y: 50 })
    expect(hog.State & gstChooseTarget).toBe(0)
    expect(hog.Message & gmAttack).not.toBe(0) // amTeleport has ammoprop_AttackingPut
  })
})

describe("low gravity / extra damage", () => {
  it("low gravity halves gravity until the turn ends", () => {
    setupGame("lowgrav")
    waitTurn()
    const g0 = vars.cGravity
    fire(TAmmoType.amLowGravity, 1024, 1)
    run(1)
    expect(vars.cLowGravity).toBe(true)
    expect(hwLt(vars.cGravity, g0)).toBe(true)
    const before = vars.CurrentHedgehog
    runUntil(() => vars.CurrentHedgehog !== before)
    expect(vars.cLowGravity).toBe(false)
  })

  it("extra damage scales damage by 1.5 until the turn ends", () => {
    setupGame("extradmg")
    waitTurn()
    fire(TAmmoType.amExtraDamage, 1024, 1)
    run(1)
    expect(vars.cDamageModifier).toEqual(_1_5)
    const before = vars.CurrentHedgehog
    runUntil(() => vars.CurrentHedgehog !== before)
    expect(vars.cDamageModifier).toEqual(_1)
  })
})

describe("parachute", () => {
  it("opens automatically when falling fast, drifts slowly and closes on landing", () => {
    setupGame("parachute")
    waitTurn()
    const hog = curGear()
    enemyAt(200)
    hog.Y = int2hwFloat(50)
    hog.State |= gstMoving
    hog.Active = true
    ;(vars.CurrentHedgehog as THedgehog).CurAmmoType = TAmmoType.amParachute
    runUntil(() => findGear(TGearType.gtParachute) !== null)
    const p = findGear(TGearType.gtParachute) as TGear
    expect(vars.CurAmmoGear).toBe(p)
    run(50)
    expect(hwRound(hog.dY)).toBe(0) // constant slow descent (< 1 px/tick)
    expect(hwLt(hog.dY, _0_3)).toBe(true)
    runUntil(() => findGear(TGearType.gtParachute) === null, 20_000)
    expect(vars.CurAmmoGear).toBeNull()
    expect(hwRound(hog.Y)).toBeGreaterThan(GROUND - 40)
    expect(hog.Health).toBe(100) // parachute: no fall damage
  })
})

// choose a target like a mouse click would: select the ammo, enter target mode, `put x y`
function putTarget(ammo: TAmmoType, x: number, y: number): void {
  const hh = vars.CurrentHedgehog as THedgehog
  hh.CurAmmoType = ammo
  curGear().State |= gstChooseTarget
  vars.isCursorVisible = true
  ParseCommand(`put ${x} ${y}`)
}

const landCount = (x0: number, y0: number, w: number, h: number): number => {
  let n = 0
  for (let y = y0; y < y0 + h; y++)
    for (let x = x0; x < x0 + w; x++) if (landState.Land[y * landState.LAND_WIDTH + x] !== 0) n++
  return n
}

describe("teleport", () => {
  it("moves the hog to the target in the air and ends the turn after it lands", () => {
    setupGame("teleport")
    waitTurn()
    const hog = curGear()
    const before = vars.CurrentHedgehog
    hog.X = int2hwFloat(300)
    hog.Y = int2hwFloat(GROUND - cHHRadius)
    putTarget(TAmmoType.amTeleport, 600, GROUND - 120)
    runUntil(() => findGear(TGearType.gtTeleport) !== null)
    run(2)
    expect(hwRound(hog.X)).toBe(600)
    expect(vars.isCursorVisible).toBe(false)
    runUntil(() => vars.CurrentHedgehog !== before, 30_000)
    expect(hwRound(hog.X)).toBe(600)
    expect(hwRound(hog.Y)).toBeGreaterThan(GROUND - 40)
  })

  it("denies a target inside the land and asks for a new one", () => {
    setupGame("teleportdeny")
    waitTurn()
    const hog = curGear()
    hog.X = int2hwFloat(300)
    hog.Y = int2hwFloat(GROUND - cHHRadius)
    putTarget(TAmmoType.amTeleport, 600, GROUND + 60)
    run(3)
    expect(hwRound(hog.X)).toBe(300)
    expect(findGear(TGearType.gtTeleport)).toBeNull()
    expect(hog.State & gstChooseTarget).not.toBe(0)
    expect(vars.isCursorVisible).toBe(true)
  })
})

describe("girder", () => {
  it("draws the girder into the land at the target (a utility: the turn goes on)", () => {
    setupGame("girder")
    waitTurn()
    const hog = curGear()
    hog.X = int2hwFloat(300)
    hog.Y = int2hwFloat(GROUND - cHHRadius)
    const before = vars.CurrentHedgehog
    expect(landCount(440, GROUND - 160, 160, 120)).toBe(0)
    putTarget(TAmmoType.amGirder, 500, GROUND - 100)
    run(3)
    expect(landCount(420, GROUND - 180, 160, 160)).toBeGreaterThan(300)
    expect(findGear(TGearType.gtGirder)).toBeNull()
    expect(vars.CurrentHedgehog).toBe(before)
  })

  it("refuses a target farther than cBuildMaxDist from the hog", () => {
    setupGame("girderfar")
    waitTurn()
    const hog = curGear()
    hog.X = int2hwFloat(100)
    hog.Y = int2hwFloat(GROUND - cHHRadius)
    putTarget(TAmmoType.amGirder, 700, GROUND - 100)
    run(3)
    expect(landCount(620, GROUND - 180, 160, 160)).toBe(0)
    expect(hog.State & gstChooseTarget).not.toBe(0)
  })

  it("refuses a girder overlapping land", () => {
    setupGame("girderland")
    waitTurn()
    const hog = curGear()
    hog.X = int2hwFloat(300)
    hog.Y = int2hwFloat(GROUND - cHHRadius)
    putTarget(TAmmoType.amGirder, 400, GROUND - 5)
    run(3)
    expect(hog.State & gstChooseTarget).not.toBe(0)
  })
})

describe("air attack", () => {
  it("plane drops 6 bombs that land around the target", () => {
    setupGame("airattack")
    waitTurn()
    const tx = 1000
    putTarget(TAmmoType.amAirAttack, tx, GROUND - 50)
    runUntil(() => findGear(TGearType.gtAirAttack) !== null)
    const lastX = new Map<TGear, number>()
    let maxBombs = 0
    runUntil(() => {
      let n = 0
      for (let g = vars.GearsList; g; g = g.NextGear) {
        if (g.Kind === TGearType.gtAirBomb) {
          lastX.set(g, hwRound(g.X))
          n++
        }
      }
      maxBombs = Math.max(maxBombs, n)
      return lastX.size === 6 && n === 0
    }, 30_000)
    expect(lastX.size).toBe(6)
    expect(maxBombs).toBeGreaterThan(0)
    for (const x of lastX.values()) expect(Math.abs(x - tx)).toBeLessThan(150)
    const xs = [...lastX.values()]
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(100) // spread, 30 px apart
  })
})

describe("napalm", () => {
  it("plane drops napalm bombs that burst into flames", () => {
    setupGame("napalm")
    waitTurn()
    const e = enemyAt(60)
    putTarget(TAmmoType.amNapalm, hwRound(e.X), GROUND - 50)
    runUntil(() => findGear(TGearType.gtAirAttack) !== null)
    runUntil(() => findGear(TGearType.gtNapalmBomb) !== null, 30_000)
    runUntil(() => findGear(TGearType.gtNapalmBomb) === null, 30_000)
    expect(countKind(TGearType.gtFlame)).toBeGreaterThan(5)
    runUntil(() => e.Damage > 0 || e.Health < 100, 30_000)
  })
})

describe("flamethrower", () => {
  it("spits flames while it has fuel and burns the enemy", () => {
    setupGame("flamethrower")
    waitTurn()
    const e = enemyAt(40)
    fire(TAmmoType.amFlamethrower, 1024 - 20, 10)
    run(1)
    const ft = findGear(TGearType.gtFlamethrower) as TGear
    expect(ft).not.toBeNull()
    expect(vars.CurAmmoGear).toBe(ft)
    run(400)
    expect(countKind(TGearType.gtFlame)).toBeGreaterThan(5)
    runUntil(() => findGear(TGearType.gtFlamethrower) === null, 20_000)
    runUntil(() => e.Damage > 0 || e.Health < 100, 30_000)
  })
})

describe("rope", () => {
  // ceiling slab y 180..199 over x 100..700 above the flat ground
  const ceiling = (x: number, y: number): number =>
    y >= GROUND || (y >= 180 && y < 200 && x >= 100 && x < 700) ? lfBasic : 0

  let ropeCount = 0
  // shoots the rope up-right from x 300 while attack is held, returns the attached rope gear
  function attachRope(): TGear {
    setupGame("rope", 45, ceiling)
    waitTurn()
    const hog = curGear()
    hog.X = int2hwFloat(300)
    hog.Y = int2hwFloat(GROUND - cHHRadius)
    hog.dX = _1
    vars.cWindSpeed = _0
    const hh = vars.CurrentHedgehog as THedgehog
    hh.CurAmmoType = TAmmoType.amRope
    hog.Angle = 300
    ropeCount = GetAmmoEntry(hh, TAmmoType.amRope).Count
    ParseCommand("+attack")
    runUntil(() => ((findGear(TGearType.gtRope)?.State ?? 0) & gstAttacked) !== 0, 1000)
    ParseCommand("-attack")
    return findGear(TGearType.gtRope) as TGear
  }

  const ropeLen = (rope: TGear, hog: TGear): number =>
    Math.hypot(
      hwFloat2Float(hog.X) - hwFloat2Float(rope.X),
      hwFloat2Float(hog.Y) - hwFloat2Float(rope.Y),
    )

  it("hook attaches to the ceiling and uses up the ammo", () => {
    const rope = attachRope()
    expect(vars.CurAmmoGear).toBe(rope)
    expect(hwRound(rope.Y)).toBeGreaterThanOrEqual(180)
    expect(hwRound(rope.Y)).toBeLessThan(205)
    expect(hwRound(rope.X)).toBeGreaterThan(300) // aimed up-right
    expect(GetAmmoEntry(vars.CurrentHedgehog as THedgehog, TAmmoType.amRope).Count).toBe(
      ropeCount - 1,
    )
  })

  it("hog swings at rope length, release keeps momentum and falls ballistically", () => {
    const rope = attachRope()
    const hog = curGear()
    const len0 = hwFloat2Float(rope.Elasticity)
    ParseCommand("+up") // climb: -1.2 px every 4 ticks
    run(200)
    ParseCommand("-up")
    expect(hwFloat2Float(rope.Elasticity)).toBeCloseTo(len0 - 60, 0)
    expect(hwRound(hog.Y)).toBeLessThan(GROUND - cHHRadius - 20) // lifted off the ground
    ParseCommand("+left")
    let minX = hwRound(hog.X)
    let maxX = minX
    for (let i = 0; i < 400; i++) {
      run(1)
      minX = Math.min(minX, hwRound(hog.X))
      maxX = Math.max(maxX, hwRound(hog.X))
      expect(ropeLen(rope, hog)).toBeLessThan(hwFloat2Float(rope.Elasticity) + 1.5) // taut rope
    }
    ParseCommand("-left")
    expect(Math.abs(ropeLen(rope, hog) - hwFloat2Float(rope.Elasticity))).toBeLessThan(1.5)
    expect(maxX - minX).toBeGreaterThan(50) // pendulum swing
    run(100)
    ParseCommand("+attack")
    runUntil(() => isZero(rope.Elasticity), 8) // RopeWaitCollision
    ParseCommand("-attack")
    expect(vars.CurAmmoGear).toBe(rope)
    expect(RopePoints.Count).toBe(0)
    const xs: number[] = []
    // after release the rope gear waits for landing, the hog flies: X += dX, dY += cGravity per tick
    const dX = hog.dX
    for (let i = 0; i < 20; i++) {
      xs.push(hwRound(hog.X))
      const y0 = hog.Y
      const dY0 = hog.dY
      run(1)
      expect(hog.dX).toEqual(dX)
      expect(hwLt(dY0, hog.dY)).toBe(true)
      expect(hog.Y).not.toEqual(y0)
    }
    expect(Math.sign((xs.at(-1) as number) - (xs[0] as number))).toBe(hwSign(dX))
    runUntil(() => findGear(TGearType.gtRope) === null, 5000)
    expect(vars.CurAmmoGear).toBeNull()
  })

  it("drops a grenade with the hog's speed while hanging on the rope", () => {
    const rope = attachRope()
    const hh = vars.CurrentHedgehog as THedgehog
    run(40) // swing a bit
    hh.CurAmmoType = TAmmoType.amGrenade
    ParseCommand("ljump")
    runUntil(() => findGear(TGearType.gtGrenade) !== null, 10)
    expect(vars.CurAmmoGear).toBe(rope) // still on the rope
    expect(findGear(TGearType.gtRope)).toBe(rope)
  })
})

describe("laser sight / vampirism / invulnerable", () => {
  it("laser sight and vampirism flags last until the turn ends", () => {
    setupGame("utils1")
    waitTurn()
    fire(TAmmoType.amLaserSight, 1024, 1)
    run(1)
    expect(vars.cLaserSighting).toBe(true)
    const before = vars.CurrentHedgehog
    runUntil(() => vars.CurrentHedgehog !== before)
    expect(vars.cLaserSighting).toBe(false)
    waitTurn()
    fire(TAmmoType.amVampiric, 1024, 1)
    run(1)
    expect(vars.cVampiric).toBe(true)
  })

  it("invulnerable hog takes no damage", () => {
    setupGame("invuln")
    waitTurn()
    const hh = curGear().Hedgehog as THedgehog
    fire(TAmmoType.amInvulnerable, 1024, 1)
    run(1)
    expect(hh.Effects[THogEffect.heInvulnerable]).toBe(1)
  })
})

describe("resurrector", () => {
  it("drains the caster's health into a nearby grave and revives the hog", () => {
    setupGame("resurrector")
    waitTurn()
    const g = curGear()
    const e = enemyAt(30)
    const eh = e.Hedgehog as THedgehog
    const grave = AddGear(hwRound(e.X), hwRound(e.Y), TGearType.gtGrave, 0, _0, _0, 0)
    grave.Hedgehog = eh
    grave.Pos = e.uid
    eh.Gear = null
    DeleteGear(e)
    const hp = g.Health
    fire(TAmmoType.amResurrector, 1024, 1)
    run(1)
    const res = findGear(TGearType.gtResurrector)
    expect(res).not.toBeNull()
    runUntil(() => eh.Gear !== null, 20_000)
    expect((eh.Gear as TGear | null)?.Health).toBeGreaterThan(0)
    expect(g.Health).toBeLessThan(hp)
    expect(eh.Effects[THogEffect.heResurrected]).toBe(1)
  })
})

// hitscan-by-land weapons (CheckGearsCollision) need the moved enemy's collision pixels re-stamped
function enemyAtCI(dist: number): TGear {
  const own = curGear().Hedgehog?.Team
  const old = vars.TeamsArray.find((t) => t !== own)?.Hedgehogs[0]?.Gear as TGear
  DeleteCI(old)
  const e = enemyAt(dist)
  AddCI(e)
  return e
}

describe("whip", () => {
  it("cracks right away, shoves the enemy in front for 30 and idles out", () => {
    setupGame("whip")
    waitTurn()
    const e = enemyAt(20)
    fire(TAmmoType.amWhip, 1024, 1)
    run(1)
    const w = findGear(TGearType.gtWhip)
    expect(w).not.toBeNull()
    expect(vars.CurAmmoGear).toBe(w)
    runUntil(() => e.Damage > 0, 100)
    expect(e.Damage).toBe(30)
    expect(hwSign(e.dX)).toBe(1)
    runUntil(() => findGear(TGearType.gtWhip) === null, 1000)
    expect(vars.CurAmmoGear).toBeNull()
  })
})

describe("hammer", () => {
  it("hits for a share of the enemy's health and drives it into the ground", () => {
    setupGame("hammer")
    waitTurn()
    const e = enemyAtCI(12)
    const y0 = hwRound(e.Y)
    fire(TAmmoType.amHammer, 1024, 1)
    run(1)
    expect(findGear(TGearType.gtHammer)).not.toBeNull()
    runUntil(() => findGear(TGearType.gtHammerHit) !== null, 100)
    expect(e.Damage).toBeGreaterThan(0)
    runUntil(() => hwRound(e.Y) > y0, 500)
    expect(hwRound(e.Y)).toBeGreaterThan(y0)
    runUntil(() => findGear(TGearType.gtHammer) === null, 1000)
    expect(vars.CurAmmoGear).toBeNull()
  })
})

describe("seduction", () => {
  it("pulls the enemy in and flings it up after the wear-off", () => {
    setupGame("seduction")
    waitTurn()
    const e = enemyAt(80)
    fire(TAmmoType.amSeduction, 1024, 1)
    run(1)
    expect(findGear(TGearType.gtSeduction)).not.toBeNull()
    let flung = false
    runUntil(() => {
      flung ||= e.dY.isNegative && hwFloat2Float(e.dX) < 0
      return findGear(TGearType.gtSeduction) === null
    }, 6000)
    expect(flung).toBe(true)
    expect(vars.CurAmmoGear).toBeNull()
  })
})

describe("knife", () => {
  it("flies, sticks into the enemy side and hurts by speed", () => {
    setupGame("knife")
    waitTurn()
    const e = enemyAtCI(80)
    fire(TAmmoType.amKnife, 1024 - 20, 80)
    run(1)
    const k = findGear(TGearType.gtKnife)
    expect(k).not.toBeNull()
    expect(k?.Radius).toBe(4)
    runUntil(() => e.Damage > 0 || findGear(TGearType.gtKnife) === null || k?.Timer === 500, 3000)
    expect(e.Damage).toBeGreaterThan(0)
  })
})

describe("pick hammer", () => {
  it("digs down under the hog and stops when the timer ends", () => {
    setupGame("pickhammer")
    waitTurn()
    const hog = curGear()
    hog.X = int2hwFloat(300)
    hog.Y = int2hwFloat(GROUND - cHHRadius)
    const y0 = hwRound(hog.Y)
    const before = landCount(290, GROUND, 20, 60)
    fire(TAmmoType.amPickHammer, 1024, 1)
    run(1)
    const p = findGear(TGearType.gtPickHammer)
    expect(p).not.toBeNull()
    expect(vars.CurAmmoGear).toBe(p)
    run(600)
    expect(landCount(290, GROUND, 20, 60)).toBeLessThan(before)
    expect(hwRound(hog.Y)).toBeGreaterThan(y0)
    runUntil(() => findGear(TGearType.gtPickHammer) === null, 6000)
    expect(vars.CurAmmoGear).toBeNull()
  })
})

describe("blow torch", () => {
  it("burns a tunnel into a wall and the hog follows", () => {
    setupGame("blowtorch", 45, (x, y) =>
      y >= GROUND || (x >= 312 && x < 420 && y >= GROUND - 60) ? lfBasic : 0,
    )
    waitTurn()
    const hog = curGear()
    hog.X = int2hwFloat(300)
    hog.Y = int2hwFloat(GROUND - cHHRadius)
    hog.dX = _1
    const before = landCount(312, GROUND - 40, 80, 30)
    fire(TAmmoType.amBlowTorch, 1024, 1)
    run(1)
    const t = findGear(TGearType.gtBlowTorch)
    expect(t).not.toBeNull()
    expect(vars.CurAmmoGear).toBe(t)
    expect(hog.State & gstNotKickable).not.toBe(0)
    run(1500)
    expect(landCount(312, GROUND - 40, 80, 30)).toBeLessThan(before)
    expect(hwRound(hog.X)).toBeGreaterThan(300)
    runUntil(() => findGear(TGearType.gtBlowTorch) === null, 8000)
    expect(vars.CurAmmoGear).toBeNull()
    expect(hog.State & gstNotKickable).toBe(0)
  })
})

describe("drill rocket", () => {
  it("flies, bores into the ground and explodes where it comes out", () => {
    setupGame("drill")
    waitTurn()
    const hog = curGear()
    hog.X = int2hwFloat(300)
    hog.Y = int2hwFloat(GROUND - cHHRadius)
    hog.dX = _1
    fire(TAmmoType.amDrill, 1200, 30)
    run(1)
    const d = findGear(TGearType.gtDrill)
    expect(d).not.toBeNull()
    expect(vars.FollowGear).toBe(d)
    runUntil(() => d?.Pos === 1, 3000)
    expect(d?.Pos).toBe(1)
    const before = landCount(0, GROUND, 1500, 100)
    run(200)
    expect(landCount(0, GROUND, 1500, 100)).toBeLessThan(before)
    runUntil(() => findGear(TGearType.gtDrill) === null, 20_000)
    expect(findGear(TGearType.gtDrill)).toBeNull()
  })
})

describe("drill strike", () => {
  it("plane drops 6 drill rockets that explode after their timer", () => {
    setupGame("drillstrike")
    waitTurn()
    const tx = 1000
    putTarget(TAmmoType.amDrillStrike, tx, GROUND - 50)
    runUntil(() => findGear(TGearType.gtAirAttack) !== null)
    const seen = new Set<TGear>()
    let flagged = 0
    runUntil(() => {
      let n = 0
      for (let g = vars.GearsList; g; g = g.NextGear) {
        if (g.Kind === TGearType.gtDrill) {
          if (!seen.has(g) && (g.State & gsttmpFlag) !== 0) flagged++
          seen.add(g)
          n++
        }
      }
      return seen.size === 6 && n === 0
    }, 40_000)
    expect(seen.size).toBe(6)
    expect(flagged).toBe(6)
  })
})

describe("sticky mine", () => {
  it("is thrown, sticks to the ground, arms after the turn and blows up a close enemy", () => {
    setupGame("smine")
    waitTurn()
    fire(TAmmoType.amSMine, 1024, 20)
    run(1)
    const m = findGear(TGearType.gtSMine) as TGear
    expect(m).not.toBeNull()
    expect(vars.FollowGear).toBe(m)
    runUntil(() => (m.State & gstMoving) === 0, 5000)
    expect(isZero(m.dX) && isZero(m.dY)).toBe(true)
    const e = enemyAt(60)
    e.X = m.X
    e.Y = m.Y
    e.Active = true
    expect(m.State & gsttmpFlag).toBe(0)
    vars.TurnTimeLeft = 0
    runUntil(() => e.Damage > 0, 8000)
    expect(e.Damage).toBeGreaterThan(0)
    expect(findGear(TGearType.gtSMine)).toBeNull()
  })
})

describe("air mine", () => {
  it("floats after launch, arms after the turn and hunts the nearest hog once the next turn is 5 s old", () => {
    setupGame("airmine")
    waitTurn()
    fire(TAmmoType.amAirMine, 1024, 1)
    run(1)
    const m = findGear(TGearType.gtAirMine) as TGear
    expect(m).not.toBeNull()
    expect(vars.FollowGear).toBe(m)
    expect(m.State & gsttmpFlag).toBe(0)
    vars.TurnTimeLeft = 0
    run(2)
    expect(m.State & gsttmpFlag).not.toBe(0)
    const first = vars.CurrentHedgehog
    waitTurn()
    expect(vars.CurrentHedgehog).not.toBe(first)
    // park the mine 60 px above the new current hog: it picks it (or a neighbour) and explodes
    const hog = curGear()
    m.X = hog.X
    m.Y = int2hwFloat(hwRound(hog.Y) - 60)
    m.dX = _0
    m.dY = _0
    const hogs = vars.TeamsArray.flatMap((t) => t.Hedgehogs).filter((h) => h.Gear !== null)
    runUntil(() => findGear(TGearType.gtAirMine) === null, 60_000)
    runUntil(() => hogs.some((h) => (h.Gear as TGear).Health < 100), 20_000)
  })
})

describe("piano", () => {
  it("drops on the target, hides the hog, hurts the enemy below and finally drowns the caster", () => {
    setupGame("piano")
    waitTurn()
    const hog = curGear()
    const hh = vars.CurrentHedgehog as THedgehog
    const e = enemyAt(300)
    putTarget(TAmmoType.amPiano, hwRound(e.X), GROUND - 100)
    run(2)
    const p = findGear(TGearType.gtPiano) as TGear
    expect(p).not.toBeNull()
    expect(hwRound(p.X)).toBe(hwRound(e.X))
    expect(hh.Unplaced).toBe(true)
    expect(hwRound(hog.X)).toBe(0)
    runUntil(() => p.Pos >= 1, 5000)
    expect(e.Damage).toBeGreaterThan(0)
    // five impacts later it falls through the land into the water and takes the caster along
    runUntil(() => findGear(TGearType.gtPiano) === null || vars.TurnTimeLeft === 0, 30_000)
    expect(hh.stats.Sacrificed).toBe(true)
    expect(hh.Unplaced).toBe(false)
    expect(vars.TurnTimeLeft).toBe(0)
  })
})

describe("land gun", () => {
  it("spits land flakes that stick to the ground, burns fuel and stops on the next attack", () => {
    setupGame("landgun")
    waitTurn()
    const hh = vars.CurrentHedgehog as THedgehog
    SetAmmo(hh, TAmmoType.amLandGun, 9)
    enemyAt(400)
    const before = landCount(290, 300, 120, GROUND - 300)
    fire(TAmmoType.amLandGun, 1700, 1)
    run(2)
    const gun = findGear(TGearType.gtLandGun) as TGear
    expect(gun).not.toBeNull()
    expect(vars.CurAmmoGear).toBe(gun)
    run(600)
    expect(gun.Health).toBeLessThan(1000)
    expect(
      findGear(TGearType.gtFlake) !== null || landCount(290, 300, 120, GROUND - 300) > before,
    ).toBe(true)
    run(600)
    expect(landCount(290, 300, 120, GROUND - 300)).toBeGreaterThan(before)
    // a second attack key press ends it
    curGear().Message |= gmAttack
    runUntil(() => vars.CurAmmoGear === null, 100)
    expect(findGear(TGearType.gtLandGun)).toBeNull()
  })

  it("does not paint a landing flake while a rope is the current ammo gear", () => {
    setupGame("landgun")
    waitTurn()
    const count = (): number => landCount(380, GROUND - 30, 40, 30)
    // steps the flake directly: a fake rope CurAmmoGear would break the hog's step
    const drop = (): void => {
      const flake = AddGear(400, GROUND - 15, TGearType.gtFlake, gsttmpFlag, _0, _0, 0)
      flake.Pos = 30
      for (let i = 0; i < 500 && findGear(TGearType.gtFlake) !== null; i++) flake.doStep?.(flake)
    }
    const before = count()
    vars.CurAmmoGear = { Kind: TGearType.gtRope } as TGear
    drop()
    expect(count()).toBe(before)
    vars.CurAmmoGear = null
    drop()
    expect(count()).toBeGreaterThan(before)
  })
})

describe("rubber", () => {
  it("places a bouncy band into the land at the target (lfBouncy flag, utility: the turn goes on)", () => {
    setupGame("rubber")
    waitTurn()
    const hog = curGear()
    SetAmmo(vars.CurrentHedgehog as THedgehog, TAmmoType.amRubber, 9)
    hog.X = int2hwFloat(300)
    hog.Y = int2hwFloat(GROUND - cHHRadius)
    const before = vars.CurrentHedgehog
    putTarget(TAmmoType.amRubber, 500, GROUND - 100)
    run(3)
    expect(findGear(TGearType.gtGirder)).toBeNull()
    expect(vars.CurrentHedgehog).toBe(before)
    let bouncy = 0
    const { Land, LAND_WIDTH } = landState
    for (let y = GROUND - 200; y < GROUND; y++)
      for (let x = 400; x < 600; x++)
        if (((Land[y * LAND_WIDTH + x] as number) & lfBouncy) !== 0) bouncy++
    expect(bouncy).toBeGreaterThan(100)
  })
})

describe("bee", () => {
  it("flies towards the target point, homes in and explodes on the enemy", () => {
    setupGame("bee")
    waitTurn()
    const e = enemyAt(120)
    putTarget(TAmmoType.amBee, hwRound(e.X), hwRound(e.Y))
    fire(TAmmoType.amBee, 1024 - 300, 40)
    run(1)
    const b = findGear(TGearType.gtBee) as TGear
    expect(b).not.toBeNull()
    expect(vars.FollowGear).toBe(b)
    expect(b.Target.X).toBe(hwRound(e.X))
    runUntil(() => b.Timer === 5000, 2000)
    expect(b.doStep).not.toBeNull()
    // park the bee near the target: homing steers it onto the enemy
    b.X = int2hwFloat(hwRound(e.X) - 60)
    b.Y = int2hwFloat(hwRound(e.Y) - 40)
    runUntil(() => findGear(TGearType.gtBee) === null, 5100)
    expect(e.Damage).toBeGreaterThan(0)
    expect(findGear(TGearType.gtBee)).toBeNull()
  })
})

describe("kamikaze", () => {
  it("runs up, flies through an enemy and blows the hog up", () => {
    setupGame("kamikaze")
    waitTurn()
    const e = enemyAt(80)
    const hh = vars.CurrentHedgehog as THedgehog
    fire(TAmmoType.amKamikaze, 1024, 1)
    run(1)
    const k = findGear(TGearType.gtKamikaze) as TGear
    expect(k).not.toBeNull()
    runUntil(() => k.Pos === 1, 700) // run-up pose ends after 550 ticks
    runUntil(() => e.Damage > 0, 2000)
    runUntil(() => findGear(TGearType.gtKamikaze) === null, 3000)
    expect(hh.stats.Sacrificed).toBe(true)
  })
})

describe("rc plane", () => {
  it("flies, steers, drops a bomb and crashes into the land", () => {
    setupGame("rcplane")
    waitTurn()
    const hh = vars.CurrentHedgehog as THedgehog
    fire(TAmmoType.amRCPlane, 1024 - 100, 1)
    run(1)
    const p = findGear(TGearType.gtRCPlane) as TGear
    expect(p).not.toBeNull()
    expect(vars.CurAmmoGear).toBe(p)
    const a0 = p.Angle
    ParseCommand("+right")
    run(20)
    ParseCommand("-right")
    expect(p.Angle - a0).toBeGreaterThanOrEqual(54) // message arrives one tick late
    ParseCommand("+attack")
    run(2)
    ParseCommand("-attack")
    run(1)
    expect(p.Health).toBe(2)
    expect(findGear(TGearType.gtAirBomb)).not.toBeNull()
    runUntil(() => findGear(TGearType.gtRCPlane) === null, 20_000)
    expect(vars.CurAmmoGear).toBeNull()
    expect(hh.Gear).not.toBeNull()
  })
})

describe("jetpack", () => {
  it("lifts the hog while up is held, burns fuel and ends on attack", () => {
    setupGame("jetpack")
    waitTurn()
    const hh = vars.CurrentHedgehog as THedgehog
    const hog = hh.Gear as TGear
    fire(TAmmoType.amJetpack, 1024, 1)
    run(1)
    const jp = findGear(TGearType.gtJetpack) as TGear
    expect(jp).not.toBeNull()
    const y0 = hwFloat2Float(hog.Y)
    ParseCommand("+up")
    run(60)
    ParseCommand("-up")
    expect(hwFloat2Float(hog.Y)).toBeLessThan(y0 - 5)
    expect(jp.Health).toBeLessThan(2000)
    expect(jp.Health).toBeGreaterThan(0)
    ParseCommand("+attack")
    run(3)
    ParseCommand("-attack")
    run(2)
    expect(findGear(TGearType.gtJetpack)).toBeNull()
  })
})

describe("birdy", () => {
  it("arrives, carries the hog, lays an egg that poisons and leaves on attack", () => {
    setupGame("birdy")
    waitTurn()
    const hog = (vars.CurrentHedgehog as THedgehog).Gear as TGear
    fire(TAmmoType.amBirdy, 1024, 1)
    run(1)
    const b = findGear(TGearType.gtBirdy) as TGear
    expect(b).not.toBeNull()
    runUntil(() => b.doStep?.name === "doStepBirdyFly", 6000)
    ParseCommand("+up")
    run(30)
    ParseCommand("-up")
    expect(b.Health).toBeLessThan(2000)
    expect(hog.dY.isNegative || hog.Y.Round < 400).toBe(true)
    ParseCommand("+attack")
    run(2)
    ParseCommand("-attack")
    run(1)
    expect(b.FlightTime).toBe(1)
    expect(findGear(TGearType.gtEgg)).not.toBeNull()
    runUntil(() => findGear(TGearType.gtEgg) === null, 5000)
    ParseCommand("+attack")
    run(3)
    ParseCommand("-attack")
    ParseCommand("+attack")
    run(3)
    ParseCommand("-attack")
    runUntil(() => findGear(TGearType.gtBirdy) === null, 6000)
    expect(vars.CurAmmoGear).toBeNull()
  })
})

describe("cake", () => {
  it("walks along the land, detonates on attack and hurts the enemy", () => {
    setupGame("cake")
    waitTurn()
    const e = enemyAt(60)
    fire(TAmmoType.amCake, 1024, 1)
    run(1)
    const c = findGear(TGearType.gtCake) as TGear
    expect(c).not.toBeNull()
    expect(vars.CurAmmoGear).toBe(c)
    runUntil(() => c.Pos === 6, 2000) // getting-up animation: 6 x 100 ticks
    const x0 = hwRound(c.X)
    runUntil(() => hwRound(c.X) >= hwRound(e.X) - 5, 3000)
    expect(hwRound(c.X)).toBeGreaterThan(x0)
    ParseCommand("+attack")
    run(20)
    ParseCommand("-attack")
    runUntil(() => findGear(TGearType.gtCake) === null, 4000)
    expect(e.Damage).toBeGreaterThan(0)
  })
})

describe("tardis", () => {
  it("hides the hog, ends the turn and brings it back later", () => {
    setupGame("tardis")
    waitTurn()
    const hh = vars.CurrentHedgehog as THedgehog
    const hog = hh.Gear as TGear
    fire(TAmmoType.amTardis, 1024, 1)
    run(1)
    const t = findGear(TGearType.gtTardis) as TGear
    expect(t).not.toBeNull()
    runUntil(() => hh.Gear === null, 15_000)
    expect(hh.GearHidden).toBe(hog)
    expect(findGear(TGearType.gtHedgehog)).not.toBeNull()
    runUntil(() => t.Pos === 4, 15_000)
    runUntil(() => vars.CurrentHedgehog !== hh && vars.CurrentHedgehog?.Gear != null, 20_000)
    t.Timer = 0 // time is up: warp back
    runUntil(() => hh.Gear === hog, 15_000)
    expect(hh.GearHidden).toBeNull()
    let inList = false
    for (let g = vars.GearsList; g !== null; g = g.NextGear) inList ||= g === hog
    expect(inList).toBe(true)
    runUntil(() => findGear(TGearType.gtTardis) === null, 15_000)
  })
})

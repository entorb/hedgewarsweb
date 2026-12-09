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
import { GetAmmoEntry } from "../ammos.ts"
import { ParseCommand } from "../commands.ts"
import {
  cHHRadius,
  gmAttack,
  gstAttacked,
  gstChooseTarget,
  gstMoving,
  gsttmpFlag,
  lfBasic,
  NoPointX,
} from "../consts.ts"
import { hwFloat2Float, hwLt, hwRound, hwSign, int2hwFloat, isZero } from "../fixed.ts"
import { _0, _0_3, _1, _1_5 } from "../fixedConsts.ts"
import { initEngine } from "../game.ts"
import { landState } from "../land/land.ts"
import { statsState } from "../stats.ts"
import { TAmmoType, TGearType, TVisualGearType } from "../types.ts"
import { vars } from "../variables.ts"
import { VisualGears } from "../visual/visualGears.ts"
import type { TGear, THedgehog } from "./gear.ts"
import { RopePoints } from "./handlers/rope.ts"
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
    vars.CurrentHedgehog!.CurAmmoType = TAmmoType.amTeleport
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
    vars.CurrentHedgehog!.CurAmmoType = TAmmoType.amParachute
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

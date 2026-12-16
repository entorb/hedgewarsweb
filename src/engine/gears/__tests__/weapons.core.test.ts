// Weapon scenario tests for weapons touching core paths (portal gun, ice gun).
import { describe, expect, it } from "vitest"
import {
  curGear,
  fire,
  GROUND,
  run,
  runUntil,
  setupGame,
  waitTurn,
} from "../../../testing/scenario.ts"
import { GetAmmoEntry } from "../../ammos.ts"
import { AddCI, DeleteCI } from "../../collisions.ts"
import { cHHRadius, lfBasic, lfIce, NoPointX } from "../../consts.ts"
import { hwNeg, hwRound, int2hwFloat } from "../../fixed.ts"
import { _0, _0_5 } from "../../fixedConsts.ts"
import { landState } from "../../land/land.ts"
import { TAmmoType, TGearType, THogEffect } from "../../types.ts"
import { vars } from "../../variables.ts"
import type { TGear, THedgehog } from "../gear.ts"
import { AddGear } from "../list.ts"

const gears = (kind: TGearType): TGear[] => {
  const r: TGear[] = []
  for (let g = vars.GearsList; g !== null; g = g.NextGear) if (g.Kind === kind) r.push(g)
  return r
}

// flat ground with walls left of x 100 and right of x 600
const walls = (x: number, y: number): number => (y >= GROUND || x < 100 || x >= 600 ? lfBasic : 0)

// current hog at (x, ground), facing `dir`
function placeHog(x: number, dir: 1 | -1): TGear {
  const g = curGear()
  DeleteCI(g)
  g.X = int2hwFloat(x)
  g.Y = int2hwFloat(GROUND - cHHRadius)
  g.dX = dir > 0 ? _0 : hwNeg(_0)
  AddCI(g)
  vars.cWindSpeed = _0
  vars.cWindSpeedf = 0
  return g
}

// shoots a portal ball and waits until it is attached to the wall
function shootPortal(hh: THedgehog, color: number, angle: number): TGear {
  GetAmmoEntry(hh, TAmmoType.amPortalGun).Pos = color
  fire(TAmmoType.amPortalGun, angle, 1)
  run(1)
  const p = gears(TGearType.gtPortal).find((g) => (g.Tag & 2) === color * 2)
  if (!p) throw new Error("no portal")
  runUntil(() => (p.Tag & 1) === 1, 2000)
  return p
}

describe("portal gun", () => {
  it("links two portals and moves a gear from one to the other", () => {
    setupGame("portal", 45, walls)
    waitTurn()
    const hh = vars.CurrentHedgehog as THedgehog
    placeHog(300, 1)
    const right = shootPortal(hh, 0, 1024)
    expect(hwRound(right.X)).toBeGreaterThanOrEqual(595)
    placeHog(300, -1)
    run(50)
    const left = shootPortal(hh, 1, 1000) // horizontal at a near-integer X: CalcSlopeTangent rejects (mx = 0)
    expect(hwRound(left.X)).toBeLessThanOrEqual(105)
    expect(right.LinkedGear).toBe(left)
    expect(left.LinkedGear).toBe(right)
    // a grenade flying right into the right portal comes out of the left one
    const g = AddGear(560, hwRound(right.Y), TGearType.gtGrenade, 0, _0_5, _0, 0)
    g.Timer = 100_000
    runUntil(() => hwRound(g.X) < 200, 500)
    expect(g.dX.isNegative).toBe(false)
    expect(g.PortalCounter).toBe(1)
  })
})

describe("ice gun", () => {
  it("freezes the land and the hog the beam hits", () => {
    setupGame("icegun")
    waitTurn()
    const hog = placeHog(300, 1)
    const own = hog.Hedgehog?.Team
    const e = vars.TeamsArray.find((t) => t !== own)?.Hedgehogs[0]?.Gear as TGear
    DeleteCI(e)
    e.X = int2hwFloat(360)
    e.Y = int2hwFloat(GROUND - cHHRadius)
    AddCI(e)
    fire(TAmmoType.amIceGun, 1121, 1) // down-right at the enemy's feet
    run(1)
    const gun = vars.CurAmmoGear as TGear
    expect(gun.Kind).toBe(TGearType.gtIceGun)
    runUntil(() => gun.Target.X !== NoPointX, 500)
    expect(Math.abs(gun.Target.X - 360)).toBeLessThan(16)
    const hh = e.Hedgehog as THedgehog
    runUntil(() => hh.Effects[THogEffect.heFrozen] > 256, 3000)
    expect(hh.Effects[THogEffect.heFrozen]).toBe(199_999)
    const { Land, LAND_WIDTH } = landState
    let ice = 0
    for (let x = gun.Target.X - 30; x <= gun.Target.X + 30; x++) {
      if (((Land[(GROUND + 2) * LAND_WIDTH + x] as number) & lfIce) !== 0) ice++
    }
    expect(ice).toBeGreaterThan(20)
  })
})

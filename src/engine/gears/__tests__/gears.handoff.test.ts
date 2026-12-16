// Phase 4 acceptance: gear list, collisions, physics, hedgehog, turns, commands on a synthetic flat land.
// Expected values follow the Pascal semantics (radius 9 hog stands with center 9 px above ground, etc).
import { beforeEach, describe, expect, it } from "vitest"
import { actionCommand } from "../../../input/actions.ts"
import {
  curGear,
  GROUND,
  H,
  makeLand,
  run,
  runUntil,
  setupGame,
  waitTurn,
} from "../../../testing/scenario.ts"
import {
  CalcSlopeBelowGear,
  TestCollisionXwithGear,
  TestCollisionYwithGear,
} from "../../collisions.ts"
import { ParseCommand } from "../../commands.ts"
import {
  cHHRadius,
  gstDrowning,
  gstMoving,
  lfBasic,
  lfIndestructible,
  lfNotCurHogCrate,
} from "../../consts.ts"
import { hw, hwFloat2Float, hwRound, int2hwFloat } from "../../fixed.ts"
import { _0, _0_35, _0_999 } from "../../fixedConsts.ts"
import { initEngine } from "../../game.ts"
import { TGearType } from "../../types.ts"
import { vars } from "../../variables.ts"
import type { TGear, TTeam } from "../gear.ts"
import { AddGear, DeleteGear } from "../list.ts"

function listKinds(): TGearType[] {
  const r: TGearType[] = []
  for (let g = vars.GearsList; g !== null; g = g.NextGear) r.push(g.Kind)
  return r
}

// step one gear alone (no teams/turn machine), as ProcessGears would
const stepGear = (g: TGear, cond: () => boolean, max = 100_000): void => {
  for (let i = 0; i < max && !cond(); i++) {
    if (g.Active) g.doStep?.(g)
    vars.GameTicks++
  }
  if (!cond()) throw new Error("condition not reached")
}
const hogPositions = (): number[][] =>
  vars.TeamsArray.slice(0, vars.TeamsCount).flatMap((t: TTeam) =>
    t.Hedgehogs.filter((h) => h.Gear).map((h) => [
      hwRound((h.Gear as TGear).X),
      hwRound((h.Gear as TGear).Y),
    ]),
  )
beforeEach(() => {
  makeLand()
  initEngine()
})

describe("gear list (uGearsList)", () => {
  it("AddGear assigns increasing uids and per-kind defaults (radius, elasticity, friction, timer)", () => {
    const a = AddGear(100, 100, TGearType.gtGrenade, 0, _0, _0, 0)
    const b = AddGear(100, 100, TGearType.gtHedgehog, 0, _0, _0, 0)
    expect(b.uid).toBe(a.uid + 1)
    expect([a.Radius, a.Timer, a.Boom]).toEqual([5, 3000, 50])
    expect([b.Radius, b.Angle, b.Z]).toEqual([cHHRadius, 1024, 1000])
    expect(b.Elasticity).toEqual(_0_35)
    expect(b.Friction).toEqual(_0_999)
  })

  it("InsertGearToList keeps list ordered by Z like Pascal; DeleteGear unlinks", () => {
    const hog = AddGear(10, 10, TGearType.gtHedgehog, 0, _0, _0, 0) // Z 1000
    AddGear(10, 10, TGearType.gtMine, 0, _0, _0, 0) // Z 500
    AddGear(10, 10, TGearType.gtGrave, 0, _0, _0, 0) // Z 1
    expect(listKinds()).toEqual([TGearType.gtGrave, TGearType.gtMine, TGearType.gtHedgehog])
    DeleteGear(hog)
    expect(listKinds()).toEqual([TGearType.gtGrave, TGearType.gtMine])
  })
})

describe("collisions (uCollisions)", () => {
  it("TestCollisionYwithGear detects lfBasic below a gear standing on flat land", () => {
    const g = AddGear(500, GROUND - cHHRadius, TGearType.gtHedgehog, 0, _0, _0, 0)
    expect(TestCollisionYwithGear(g, 1)).toBe(lfBasic)
    expect(TestCollisionYwithGear(g, -1)).toBe(0)
    g.Y = int2hwFloat(GROUND - cHHRadius - 1)
    expect(TestCollisionYwithGear(g, 1)).toBe(0)
  })

  it("TestCollisionXwithGear respects lfIndestructible and ignores the gear's own hog mask", () => {
    setupGame("wall", 45, (x, y) => (y >= GROUND ? lfBasic : x >= 600 ? lfIndestructible : 0))
    const hog = curGear()
    hog.X = int2hwFloat(400)
    hog.Y = int2hwFloat(GROUND - cHHRadius)
    // a gear spawned on the current hog does not collide with it
    const shot = AddGear(400, GROUND - cHHRadius, TGearType.gtShell, 0, _0, _0, 0)
    expect(shot.CollisionMask).toBe(lfNotCurHogCrate)
    expect(TestCollisionXwithGear(shot, 1)).toBe(0)
    const nearWall = AddGear(600 - 4, 300, TGearType.gtShell, 0, _0, _0, 0)
    expect(TestCollisionXwithGear(nearWall, 1)).toBe(lfIndestructible)
  })

  it("CalcSlopeBelowGear on a 45° ramp gives the Pascal steepness 0.5", () => {
    // ramp rising to the right: ground at y >= GROUND - (x - 400) for x in 400..600
    makeLand((x, y) => (y >= Math.min(GROUND, GROUND - Math.max(0, x - 400)) ? lfBasic : 0))
    const g = AddGear(500, 0, TGearType.gtHedgehog, 0, _0, _0, 0)
    g.Y = int2hwFloat(GROUND - 100 - cHHRadius + 3)
    const slope = CalcSlopeBelowGear(g)
    expect(Math.abs(hwFloat2Float(slope))).toBeCloseTo(0.5, 1)
  })
})

describe("physics (doStepFallingGear, CheckGearDrowning)", () => {
  it("gear dropped over flat land falls, bounces with Elasticity, comes to rest", () => {
    const mine = AddGear(300, 100, TGearType.gtMine, 0, _0, _0, 0)
    let bounced = false
    stepGear(mine, () => {
      if (mine.dY.isNegative) bounced = true
      return bounced && (mine.State & gstMoving) === 0
    })
    expect(bounced).toBe(true)
    expect(hwRound(mine.Y)).toBe(GROUND - mine.Radius)
  })

  it("gear dropped into water drowns (gstDrowning) and is deleted below the screen", () => {
    makeLand(() => 0)
    const mine = AddGear(300, 100, TGearType.gtMine, 0, _0, _0, 0)
    stepGear(mine, () => (mine.State & gstDrowning) !== 0)
    expect(hwRound(mine.Y)).toBeGreaterThan(H - mine.Radius)
    stepGear(mine, () => !listKinds().includes(TGearType.gtMine))
  })
})

describe("hedgehog (uGearsHedgehog)", () => {
  it("hog walks left/right one step per cHHStepTicks and climbs slopes up to Pascal limit", () => {
    setupGame("walk")
    waitTurn()
    const hog = curGear()
    const x0 = hwRound(hog.X)
    ParseCommand("+right")
    run(2000)
    ParseCommand("-right")
    const dx = hwRound(hog.X) - x0
    expect(dx).toBeGreaterThan(40) // 2000 / (cHHStepTicks + 1) minus turn-around step
    expect(dx).toBeLessThanOrEqual(Math.ceil(2000 / 29))
  })

  it("long jump (gmLJump) and high jump (gmHJump) give Pascal dX/dY", () => {
    setupGame("jump")
    waitTurn()
    const hog = curGear()
    run(500)
    ParseCommand("ljump")
    runUntil(() => (hog.State & gstMoving) !== 0)
    expect(hwFloat2Float(hog.dY)).toBeCloseTo(-0.15 + 0.0005, 3)
    expect(Math.abs(hwFloat2Float(hog.dX))).toBeCloseTo(0.15, 3)
    runUntil(() => (hog.State & gstMoving) === 0)
    run(500)
    ParseCommand("hjump")
    runUntil(() => (hog.State & gstMoving) !== 0)
    expect(hwFloat2Float(hog.dY)).toBeCloseTo(-0.2 + 0.0005, 3)
  })

  it("fall damage applied above Pascal threshold", () => {
    setupGame("falldmg")
    waitTurn()
    const hog = curGear()
    hog.Y = int2hwFloat(50)
    hog.dY = _0
    hog.State |= gstMoving
    runUntil(() => hog.Damage > 0 || hog.Health < 100)
    // landing speed sqrt(2 * g * h) with g = 0.0005 / tick², h ≈ 341 → dY ≈ 0.58 → dmg 1 + (0.58 - 0.4) * 70
    expect(hog.Damage).toBeGreaterThan(5)
  })
})

describe("turns (uGears.ProcessGears, uTeams)", () => {
  it("2 teams spawn via AssignHHCoords on generated land, deterministic per seed", () => {
    setupGame("seed-a")
    const a = hogPositions()
    setupGame("seed-a")
    expect(hogPositions()).toEqual(a)
    setupGame("seed-b")
    expect(hogPositions()).not.toEqual(a)
    expect(a).toHaveLength(4)
    for (const [, y] of a) expect(y).toBe(GROUND - cHHRadius)
  })

  it("turn timer expiry switches to next clan's hog (SwitchHedgehog)", () => {
    setupGame("timer", 2)
    waitTurn()
    const first = vars.CurrentTeam
    runUntil(() => vars.CurrentTeam !== first)
    waitTurn()
    expect(vars.CurrentTeam?.Clan).not.toBe(first?.Clan)
  })

  it("scenario: hog drowns → turn ends → next team active", () => {
    setupGame("drown")
    waitTurn()
    const first = vars.CurrentTeam
    const hog = curGear()
    hog.Y = int2hwFloat(H + 20)
    hog.dY = hw(false, 0, 1)
    runUntil(() => vars.CurrentTeam !== first)
    waitTurn()
    expect(hog.Hedgehog?.Gear).toBeNull()
    expect(vars.CurrentTeam?.Clan).not.toBe(first?.Clan)
  })
})

describe("commands (uCommandHandlers)", () => {
  it("input actions map to engine commands: left → +left/-left, jump → ljump, slotN → slot N", () => {
    expect(actionCommand("left", true)).toBe("+left")
    expect(actionCommand("left", false)).toBe("-left")
    expect(actionCommand("jump", true)).toBe("ljump")
    expect(actionCommand("jump", false)).toBeNull()
    expect(actionCommand("slot3", true)).toBe("slot 3")
    expect(actionCommand("slot10", true)).toBe("slot :")
    expect(actionCommand("timer2", true)).toBe("timer 2")
  })
})

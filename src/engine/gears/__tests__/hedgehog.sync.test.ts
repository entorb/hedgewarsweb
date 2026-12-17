// Hedgehog step parts vs uGearsHedgehog.pas: doStepHedgehogGone (701), moveHedgehogOutOfWall (966),
// airborne branch of doStepHedgehogMoving (1048), world wrap in doStepHedgehog (1566).
// Expected end states follow the Pascal routines step by step.
import { beforeEach, describe, expect, it } from "vitest"
import { curGear, GROUND, setupGame, waitTurn } from "../../../testing/scenario.ts"
import { DeleteCI } from "../../collisions.ts"
import { cCurrHHZ, gfMoreWind, gstCollision, gstMoving, lfBasic } from "../../consts.ts"
import { hw, hwAdd, hwDiv, hwMul, int2hwFloat } from "../../fixed.ts"
import { _0, _0_999, _2 } from "../../fixedConsts.ts"
import { landState } from "../../land/land.ts"
import { TWorldEdge } from "../../types.ts"
import { vars } from "../../variables.ts"
import type { TGear } from "../gear.ts"
import { doStepHedgehog, doStepHedgehogGone, doStepHedgehogMoving } from "../hedgehog.ts"

const QUARTER = 0x40_00_00_00
const raw = (f: { isNegative: boolean; Round: number; Frac: number }) => [
  f.isNegative,
  f.Round,
  f.Frac,
]

// lift the current hog to (x, y) with speed, collision removed
const park = (x: number, y: number, dX = _0, dY = _0): TGear => {
  const g = curGear()
  DeleteCI(g)
  g.X = int2hwFloat(x)
  g.Y = int2hwFloat(y)
  g.dX = dX
  g.dY = dY
  g.Active = true
  return g
}

describe("doStepHedgehogGone", () => {
  beforeEach(() => {
    setupGame("hhgone")
    waitTurn()
  })

  it("starts the 11-frame warp, counts frames, deletes at Timer 1", () => {
    const g = curGear()
    g.Timer = 0
    doStepHedgehogGone(g)
    expect([g.Timer, g.Pos, g.Z]).toEqual([715, 0, cCurrHHZ])
    for (let i = 0; i < 714; i += 1) {
      doStepHedgehogGone(g)
    }
    // Timer 714 → 1: Pos counts multiples of 65 in [1, 714] = 10
    expect([g.Timer, g.Pos]).toEqual([1, 10])
    doStepHedgehogGone(g)
    let p = vars.GearsList
    while (p !== null && p !== g) {
      p = p.NextGear
    }
    expect(p).toBeNull()
  })

  it("unplaced hog does nothing", () => {
    const g = curGear()
    g.Timer = 0
    const pos = g.Pos
    ;(g.Hedgehog as { Unplaced: boolean }).Unplaced = true
    doStepHedgehogGone(g)
    expect([g.Timer, g.Pos]).toEqual([0, pos])
  })
})

describe("doStepHedgehogMoving airborne", () => {
  beforeEach(() => {
    setupGame("hhfall", 45, (_x, y) => (y >= GROUND || y < 100 ? lfBasic : 0))
    waitTurn()
  })

  it("free fall adds cGravity, keeps dX, sets gstMoving", () => {
    const g = park(300, 200, hw(false, 0, QUARTER))
    doStepHedgehogMoving(g)
    expect(raw(g.dY)).toEqual(raw(vars.cGravity))
    expect(raw(g.dX)).toEqual([false, 0, QUARTER])
    expect(g.State & gstMoving).toBe(gstMoving)
  })

  it("rising into the ceiling zeroes dY and clears gstCollision", () => {
    const g = park(300, 105, _0, hw(true, 0, QUARTER))
    g.State |= gstCollision
    doStepHedgehogMoving(g)
    expect(raw(g.dY)).toEqual(raw(vars.cGravity))
  })

  it("underwater falls at half gravity times 0.999", () => {
    landState.cWaterLine = 150
    const g = park(300, 200)
    doStepHedgehogMoving(g)
    expect(raw(g.dY)).toEqual(raw(hwMul(hwDiv(vars.cGravity, _2), _0_999)))
  })

  it("gfMoreWind pushes a fast hog by cWindSpeed / Density", () => {
    landState.GameFlags |= gfMoreWind
    vars.cWindSpeed = hw(false, 0, 0x01_00_00_00)
    const dX = hw(false, 0, 0x90_00_00_00) // 0.5625 > 0.55
    const g = park(300, 200, dX)
    doStepHedgehogMoving(g)
    expect(raw(g.dX)).toEqual(raw(hwAdd(dX, hwDiv(vars.cWindSpeed, g.Density))))
  })
})

describe("moveHedgehogOutOfWall", () => {
  it("walks a grounded hog left out of a wall at x >= 505", () => {
    setupGame("hhwall", 45, (x, y) => (y >= GROUND || (x >= 505 && x < 600) ? lfBasic : 0))
    waitTurn()
    const g = park(500, GROUND - 9)
    doStepHedgehogMoving(g)
    // collxr (wall at X - 1 + 9) holds down to X = 497, X = 496 is free on both sides
    expect(raw(g.X)).toEqual([false, 496, 0])
  })
})

describe("doStepHedgehog world wrap", () => {
  it("weWrap: land just behind the far edge parks the hog at rightX, dX zeroed", () => {
    setupGame("hhwrap", 45, (x, y) => (y >= GROUND || (x >= 105 && x <= 115) ? lfBasic : 0))
    waitTurn()
    landState.WorldEdge = TWorldEdge.weWrap
    landState.leftX = 100
    landState.rightX = 900
    const g = park(902, GROUND - 9, hw(false, 0, QUARTER))
    doStepHedgehog(g)
    // tX 902 > leftX + 18 → RightX; dX keeps its sign, 0
    expect(raw(g.X)).toEqual([false, 900, 0])
    expect(raw(g.dX)).toEqual([false, 0, 0])
  })
})

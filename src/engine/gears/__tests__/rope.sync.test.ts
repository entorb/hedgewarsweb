// Rope hook flight vs uGearsHandlersRope.pas:406 doStepRopeAttach and :128 doStepRopeWork prologue.
// Expected end states follow the Pascal routines step by step.
import { beforeEach, describe, expect, it } from "vitest"
import { curGear, GROUND, setupGame, waitTurn } from "../../../testing/scenario.ts"
import { gmAttack, gstAttacked } from "../../consts.ts"
import { hw, int2hwFloat } from "../../fixed.ts"
import { landState } from "../../land/land.ts"
import { TGearType, TWorldEdge } from "../../types.ts"
import { vars } from "../../variables.ts"
import type { TGear } from "../gear.ts"
import { doStepRope } from "../handlers/rope.ts"
import { AddGear } from "../list.ts"

const raw = (f: { isNegative: boolean; Round: number; Frac: number }) => [
  f.isNegative,
  f.Round,
  f.Frac,
]

const inList = (g: TGear): boolean => {
  let p = vars.GearsList
  while (p !== null && p !== g) {
    p = p.NextGear
  }
  return p !== null
}

// rope hook at (x, y) flying with -d (doStepRope negates), attack held
const hook = (x: number, y: number, dX: number, dY: number): TGear => {
  const g = AddGear(
    x,
    y,
    TGearType.gtRope,
    0,
    hw(dX < 0, Math.abs(dX), 0),
    hw(dY < 0, Math.abs(dY), 0),
    0,
  )
  g.Hedgehog = curGear().Hedgehog
  g.Message = gmAttack
  doStepRope(g)
  return g
}

const step = (g: TGear): void => (g.doStep as (x: TGear) => void)(g)

beforeEach(() => {
  setupGame("ropesync")
  waitTurn()
})

describe("doStepRopeAttach", () => {
  it("weBounce: a hook bounced back inside by WorldWrap survives", () => {
    landState.WorldEdge = TWorldEdge.weBounce
    landState.leftX = 100
    landState.rightX = 900
    const g = hook(97, 200, 2, 0) // flies to 99 with dX -2
    step(g)
    // bounce left: X = leftX + Radius 3, dX positive; then hwRound(X) 103 > leftX
    expect(inList(g)).toBe(true)
    expect(raw(g.X)).toEqual([false, 103, 0])
    expect(raw(g.dX)).toEqual([false, 2, 0])
  })

  it("hits land at length >= 10: attaches and uses the rope", () => {
    const g = hook(300, GROUND - 2, 0, 1)
    g.Elasticity = int2hwFloat(20)
    step(g)
    expect(raw(g.Y)).toEqual([false, GROUND - 1, 0])
    expect(raw(g.Elasticity)).toEqual([false, 21, 0])
    expect(g.doStep?.name).toBe("doStepRopeWork")
    expect(g.State & gstAttacked).toBe(gstAttacked)
  })

  it("hits land below length 10: Elasticity 10000 exceeds Friction, rope dropped", () => {
    const g = hook(300, GROUND - 2, 0, 1)
    step(g)
    expect(raw(g.Elasticity)).toEqual([false, 10_000, 0])
    expect(inList(g)).toBe(false)
  })
})

describe("doStepRopeWork prologue", () => {
  it("PortalCounter set: rope released", () => {
    const g = hook(300, GROUND - 2, 0, 1)
    g.Elasticity = int2hwFloat(20)
    step(g)
    g.PortalCounter = 1
    step(g)
    expect(inList(g)).toBe(false)
  })
})

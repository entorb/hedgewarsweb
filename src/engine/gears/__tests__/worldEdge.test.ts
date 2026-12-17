// World-edge helpers vs uGearsUtils.pas:1793 WorldWrap (incl. weBounce part) and uUtils.pas:628
// CalcWorldWrap. Expected raw words derived from the Pascal routines.
import { beforeEach, describe, expect, it } from "vitest"
import { setupGame } from "../../../testing/scenario.ts"
import { gstInBounceEdge } from "../../consts.ts"
import { hw, int2hwFloat } from "../../fixed.ts"
import { landState } from "../../land/land.ts"
import { TGearType, TWorldEdge } from "../../types.ts"
import { vars } from "../../variables.ts"
import type { TGear } from "../gear.ts"
import { AddGear } from "../list.ts"
import { CalcWorldWrap, WorldWrap } from "../utils.ts"

const HALF = 0x80_00_00_00
const QUARTER = 0x40_00_00_00

const edges = (we: TWorldEdge): void => {
  landState.WorldEdge = we
  landState.leftX = 100
  landState.rightX = 900
}

// gear at raw X with dX, radius 5
const gearAt = (X: { neg: boolean; r: number; f: number }, dX = hw(true, 0, QUARTER)): TGear => {
  const g = AddGear(500, 100, TGearType.gtGrenade, 0, dX, hw(false, 0, 0), 0)
  g.X = hw(X.neg, X.r, X.f)
  g.Radius = 5
  return g
}

const raw = (f: { isNegative: boolean; Round: number; Frac: number }) => [
  f.isNegative,
  f.Round,
  f.Frac,
]

beforeEach(() => {
  setupGame("worldedge")
  vars.LeftImpactTimer = 0
  vars.RightImpactTimer = 0
})

describe("CalcWorldWrap", () => {
  it("weNone keeps X", () => {
    edges(TWorldEdge.weNone)
    expect(CalcWorldWrap(50, 10)).toBe(50)
  })

  it("weWrap shifts by the world width only strictly outside", () => {
    edges(TWorldEdge.weWrap)
    expect([50, 950, 100, 900].map((x) => CalcWorldWrap(x, 10))).toEqual([850, 150, 100, 900])
  })

  it("weBounce clamps only when the whole radius is outside", () => {
    edges(TWorldEdge.weBounce)
    expect([85, 95, 915, 905].map((x) => CalcWorldWrap(x, 10))).toEqual([110, 95, 890, 905])
  })
})

describe("WorldWrap", () => {
  it("weNone and inside the edges: no change", () => {
    edges(TWorldEdge.weNone)
    const g = gearAt({ neg: false, r: 50, f: 0 })
    expect(WorldWrap(g)).toBe(false)
    edges(TWorldEdge.weWrap)
    g.X = int2hwFloat(900)
    expect(WorldWrap(g)).toBe(false)
    expect(raw(g.X)).toEqual([false, 900, 0])
  })

  it("weWrap adds/subtracts the width, keeps Frac, sets impact timers 150", () => {
    edges(TWorldEdge.weWrap)
    const g = gearAt({ neg: false, r: 50, f: HALF })
    expect(WorldWrap(g)).toBe(true)
    expect(raw(g.X)).toEqual([false, 850, HALF])
    expect([vars.LeftImpactTimer, vars.RightImpactTimer]).toEqual([150, 150])
    g.X = hw(false, 901, HALF)
    expect(WorldWrap(g)).toBe(true)
    expect(raw(g.X)).toEqual([false, 101, HALF])
    // -0.5: hwRound = 0 < leftX -> -0.5 + 800
    g.X = hw(true, 0, HALF)
    expect(WorldWrap(g)).toBe(true)
    expect(raw(g.X)).toEqual([false, 799, HALF])
  })

  it("weSea/weSky outside: true without changes", () => {
    edges(TWorldEdge.weSea)
    const g = gearAt({ neg: false, r: 50, f: HALF })
    expect(WorldWrap(g)).toBe(true)
    expect(raw(g.X)).toEqual([false, 50, HALF])
    expect(vars.LeftImpactTimer).toBe(0)
  })

  it("weBounce left: gear moving left snaps to leftX + Radius, dX turns positive", () => {
    edges(TWorldEdge.weBounce)
    const g = gearAt({ neg: false, r: 98, f: HALF })
    expect(WorldWrap(g)).toBe(true)
    expect(raw(g.X)).toEqual([false, 105, 0])
    expect(raw(g.dX)).toEqual([false, 0, QUARTER])
    expect([vars.LeftImpactTimer, vars.RightImpactTimer]).toEqual([333, 0])
  })

  it("weBounce right: gear moving right snaps to rightX - Radius, dX turns negative", () => {
    edges(TWorldEdge.weBounce)
    const g = gearAt({ neg: false, r: 903, f: 0 }, hw(false, 1, QUARTER))
    expect(WorldWrap(g)).toBe(true)
    expect(raw(g.X)).toEqual([false, 895, 0])
    expect(raw(g.dX)).toEqual([true, 1, QUARTER])
    expect([vars.LeftImpactTimer, vars.RightImpactTimer]).toEqual([0, 333])
  })

  it("weBounce: non-hog moving away or resting does not bounce", () => {
    edges(TWorldEdge.weBounce)
    const g = gearAt({ neg: false, r: 98, f: 0 }, hw(false, 0, QUARTER))
    expect(WorldWrap(g)).toBe(false)
    g.dX = hw(false, 0, 0)
    expect(WorldWrap(g)).toBe(false)
    g.dX = hw(true, 0, 0) // -0 is zero too
    expect(WorldWrap(g)).toBe(false)
    expect(raw(g.X)).toEqual([false, 98, 0])
    expect(vars.LeftImpactTimer).toBe(0)
  })

  it("weBounce: hog bounces regardless of dX direction", () => {
    edges(TWorldEdge.weBounce)
    const g = gearAt({ neg: false, r: 902, f: 0 }, hw(true, 0, QUARTER))
    g.Kind = TGearType.gtHedgehog
    expect(WorldWrap(g)).toBe(true)
    expect(raw(g.X)).toEqual([false, 895, 0])
    expect(raw(g.dX)).toEqual([true, 0, QUARTER])
    g.X = int2hwFloat(99)
    g.dX = hw(false, 0, 0)
    expect(WorldWrap(g)).toBe(true)
    expect(raw(g.X)).toEqual([false, 105, 0])
    expect(raw(g.dX)).toEqual([false, 0, 0])
  })

  it("weBounce: gstInBounceEdge keeps X, flips dX, flag stays while outside", () => {
    edges(TWorldEdge.weBounce)
    const g = gearAt({ neg: false, r: 98, f: HALF })
    g.State |= gstInBounceEdge
    expect(WorldWrap(g)).toBe(true)
    expect(raw(g.X)).toEqual([false, 98, HALF])
    expect(raw(g.dX)).toEqual([false, 0, QUARTER])
    expect(g.State & gstInBounceEdge).not.toBe(0)
  })
})

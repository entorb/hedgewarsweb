// Air mine vs uGearsHandlersMess.pas:2061 doStepAirMine (air friction :2085, tracking :2218).
// Expected end states follow the Pascal routine; AddGear sets Power = cMaxWindSpeed div 2, Pos = cMaxWindSpeed * 3 div 2 (QWord).
import { beforeEach, describe, expect, it } from "vitest"
import { curGear, setupGame, waitTurn } from "../../../testing/scenario.ts"
import { gsttmpFlag } from "../../consts.ts"
import { hw, hwRound } from "../../fixed.ts"
import { landState } from "../../land/land.ts"
import { TGearType, TWorldEdge } from "../../types.ts"
import { vars } from "../../variables.ts"
import type { TGear } from "../gear.ts"
import { doStepAirMine } from "../handlers/airmine.ts"
import { AddGear } from "../list.ts"

const raw = (f: { isNegative: boolean; Round: number; Frac: number }) => [
  f.isNegative,
  f.Round,
  f.Frac,
]

const POWER = 536_871 // cMaxWindSpeed 1073742 div 2
const POS = 1_610_613 // 1073742 * 3 div 2

beforeEach(() => {
  setupGame("airminesync")
  waitTurn()
})

describe("doStepAirMine", () => {
  it("defaults match Pascal AddGear", () => {
    const g = AddGear(100, 50, TGearType.gtAirMine, 0, hw(false, 0, 0), hw(false, 0, 0), 0)
    expect([g.Power, g.Pos, g.Angle]).toEqual([POWER, POS, 175])
  })

  it("unarmed: air friction scales dX by 1 - Pos, then flies", () => {
    vars.GameTicks = 0x1_00
    const g = AddGear(100, 50, TGearType.gtAirMine, 0, hw(false, 0, 2 ** 31), hw(false, 0, 0), 0)
    doStepAirMine(g)
    // (2^31 * (2^32 - POS)) shr 32
    expect(raw(g.dX)).toEqual([false, 0, 2_146_678_341])
    expect(raw(g.X)).toEqual([false, 100, 2_146_678_341])
    expect(raw(g.dY)).toEqual([false, 0, 0])
  })

  const armed = (): [TGear, TGear] => {
    const hog = curGear()
    vars.GameTicks = 0x10_00 // not seek tick (17), not fall tick (15)
    vars.ReadyTimeLeft = 0
    vars.TurnTimeLeft = vars.cHedgehogTurnTime - 6000
    const g = AddGear(
      hwRound(hog.X) - 100,
      hwRound(hog.Y) - 50,
      TGearType.gtAirMine,
      0,
      hw(false, 0, 0),
      hw(false, 0, 0),
      0,
    )
    g.State |= gsttmpFlag
    g.Pos = 0
    g.FlightTime = vars.GameTicks
    g.Hedgehog = hog.Hedgehog
    return [g, hog]
  }

  it("armed: accelerates towards the hunted hog by Power", () => {
    const [g, hog] = armed()
    doStepAirMine(g)
    expect(g.Hedgehog?.Gear).toBe(hog)
    expect(raw(g.dX)).toEqual([false, 0, POWER])
    expect(raw(g.dY)).toEqual([false, 0, POWER])
  })

  it("weWrap: takes the shorter way round the edge", () => {
    const [g, hog] = armed()
    landState.WorldEdge = TWorldEdge.weWrap
    landState.leftX = hwRound(g.X) - 20
    landState.rightX = hwRound(hog.X) + 20
    doStepAirMine(g)
    // targ.X - X = 100 > (X - LeftX) + (RightX - targ.X) = 40
    expect(raw(g.dX)).toEqual([true, 0, POWER])
  })

  it("hunted hog out of escape range: target dropped, no tracking", () => {
    const [g] = armed()
    g.Angle = 10 // escape diamond 90 < 150
    doStepAirMine(g)
    expect(g.Hedgehog).toBeNull()
    expect(raw(g.dX)).toEqual([false, 0, 0])
  })
})

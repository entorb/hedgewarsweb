import { expect, it } from "vitest"
import { cMaxAngle } from "../../../engine/consts.ts"
import { hwRound, int2hwFloat } from "../../../engine/fixed.ts"
import { initEngine } from "../../../engine/game.ts"
import { curGear, GROUND, makeLand, setupGame, waitTurn } from "../../../testing/scenario.ts"
import { laserEnd } from "../laserSight.ts"

it("laser beam aimed down ends on the ground", () => {
  makeLand()
  initEngine()
  setupGame("laserbeam")
  waitTurn()
  const g = curGear()
  g.X = int2hwFloat(300)
  g.Y = int2hwFloat(GROUND - 9)
  g.Angle = cMaxAngle / 2 + 256 // below the horizon
  const e = laserEnd(g)
  expect(e.y1).toBeGreaterThanOrEqual(GROUND)
  expect(hwRound(g.X)).toBeLessThan(e.x1 + 1000)
})

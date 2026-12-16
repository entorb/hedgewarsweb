// Phase 7c scenario tests: Walk moves the bot to better places; bot level changes accuracy.
import { describe, expect, it } from "vitest"
import { enemiesHurt, weaponGame } from "../../../testing/aiScenario.ts"
import { GROUND, runUntil } from "../../../testing/scenario.ts"
import { gstHHThinking, posCaseHealth } from "../../consts.ts"
import { hwRound } from "../../fixed.ts"
import { _0 } from "../../fixedConsts.ts"
import { AddGear } from "../../gears/list.ts"
import { TAmmoType, TGearType } from "../../types.ts"
import { vars } from "../../variables.ts"
import { aiState } from "../ai.ts"

const hasCase = (): boolean => {
  for (let g = vars.GearsList; g; g = g.NextGear) if (g.Kind === TGearType.gtCase) return true
  return false
}

describe("AI walk", () => {
  it("bot without a usable weapon walks to a health crate and picks it up", () => {
    // rope has no AmmoTest: nothing rates, only the crate bonus (RatePlace) does
    const { me } = weaponGame(TAmmoType.amRope, { me: 300, enemy: { x: 900 } })
    const c = AddGear(380, GROUND - 16, TGearType.gtCase, 0, _0, _0, 0)
    c.Pos = posCaseHealth
    c.Health = 25
    me.Health = 50
    runUntil(() => (me.State & gstHHThinking) !== 0, 200)
    runUntil(() => (me.State & gstHHThinking) === 0, 2000)
    expect(aiState.BestActions.isWalkingToABetterPlace).toBe(true)
    runUntil(() => !hasCase(), 10_000)
    expect(hwRound(me.X)).toBeGreaterThan(340)
    expect(me.Health).toBe(75)
  })

  it("level 5 bot deals less damage than level 1 over several shots (aim noise)", () => {
    const damage = (level: number): number => {
      let n = 0
      for (let i = 0; i < 12; i++) {
        // short turn: little walking (level 5 none), the shot is what differs
        const { me, enemies } = weaponGame(TAmmoType.amBazooka, {
          level,
          turnTime: 15,
          me: 150,
          enemy: { x: 750 },
        })
        runUntil(() => enemiesHurt(enemies) || vars.CurrentHedgehog?.Gear !== me, 30_000)
        n += enemies.reduce((d, e) => d + e.Damage + 100 - e.Health, 0)
      }
      return n
    }
    expect(damage(1)).toBeGreaterThan(damage(5)) // stream-sensitive: more shots average it out
  }, 30_000)
})

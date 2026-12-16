import { beforeEach, describe, expect, it } from "vitest"
import { curGear, run, runUntil, setupGame, waitTurn } from "../../../testing/scenario.ts"
import { gmRight, gstHHThinking } from "../../consts.ts"
import { hwRound } from "../../fixed.ts"
import type { TGear, TTeam } from "../../gears/gear.ts"
import { TAmmoType, TGearType } from "../../types.ts"
import { vars } from "../../variables.ts"
import { aia_Weapon } from "../actions.ts"
import { aiState, BeginThink, cloneGear } from "../ai.ts"
import { HHGo, TJumpType } from "../misc.ts"

const hogs = (team: TTeam): TGear[] => team.Hedgehogs.flatMap((h) => (h.Gear ? [h.Gear] : []))

function botGame(level: number): void {
  setupGame("{ai-bazooka-1}", 10) // short turn: little walking, a full-arsenal think stays fast
  for (const t of vars.TeamsArray) for (const h of t.Hedgehogs) h.BotLevel = level
}

describe("AI bazooka (Phase 7a)", () => {
  beforeEach(() => botGame(1))

  it("bot thinks, selects the bazooka and damages an enemy", () => {
    waitTurn()
    const me = curGear()
    const myTeam = vars.CurrentTeam as TTeam
    const enemies = vars.TeamsArray.filter((t) => t.Clan !== myTeam.Clan).flatMap(hogs)
    // thinking starts 50 ms into the turn; the in-process thinker delays the result 700 ticks
    runUntil(() => (me.State & gstHHThinking) !== 0, 200)
    runUntil(() => (me.State & gstHHThinking) === 0, 2000)
    const B = aiState.BestActions
    expect(B.Count).toBeGreaterThan(0)
    expect(B.actions.some((a) => a.Action === aia_Weapon && a.Param === TAmmoType.amBazooka)).toBe(
      true,
    )
    let shell = false
    runUntil(() => {
      for (let g = vars.GearsList; g; g = g.NextGear) shell ||= g.Kind === TGearType.gtShell
      return enemies.some((e) => e.Damage > 0 || e.Health < 100)
    }, 20_000)
    expect(shell).toBe(true)
    expect(me.Hedgehog?.CurAmmoType).toBe(TAmmoType.amBazooka)
  })

  it("an expired worker deadline stops the think at once without the 700 ms wait", () => {
    waitTurn()
    const r = BeginThink(curGear(), () => true)
    expect(r?.delay).toBe(0)
    expect(aiState.StopThinking).toBe(true)
  })

  it("human input is not needed: bot turns end on their own", () => {
    waitTurn()
    const first = vars.CurrentTeam
    run(1)
    runUntil(() => vars.CurrentTeam !== first, 60_000)
    expect(vars.CurrentTeam).not.toBe(first)
  })
})

describe("AI walk simulation", () => {
  it("HHGo steps a gear copy 1 px on flat land and leaves the real hog alone", () => {
    botGame(1)
    waitTurn()
    const real = curGear()
    const me = cloneGear(real)
    me.Message = gmRight
    const alt = cloneGear(me)
    const info = { Ticks: 0, FallPix: 0, JumpType: TJumpType.jmpNone }
    const x = hwRound(me.X)
    expect(HHGo(me, alt, info)).toBe(true)
    expect(hwRound(me.X)).toBe(x + 1)
    expect(info.Ticks).toBe(29) // cHHStepTicks
    expect(hwRound(real.X)).toBe(x)
  })
})

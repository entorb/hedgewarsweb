import { describe, expect, it } from "vitest"
import { curGear, runUntil, setupGame, waitTurn } from "../../../testing/scenario.ts"
import { landState } from "../../land/land.ts"
import { TAmmoType } from "../../types.ts"
import { vars } from "../../variables.ts"
import { aia_Weapon } from "../actions.ts"
import { BeginThink } from "../ai.ts"
import { applySnapshot, makeSnapshot } from "../snapshot.ts"

const picks = (r: ReturnType<typeof BeginThink>): number[] =>
  r?.actions.actions
    .slice(0, r.actions.Count)
    .flatMap((a) => (a.Action === aia_Weapon ? [a.Param] : [])) ?? []

describe("AI worker snapshot", () => {
  it("a cloned snapshot rebuilds a state on which Think picks the same weapon", () => {
    setupGame("{ai-snapshot}", 10) // short turn: little walking, a full-arsenal think stays fast
    for (const t of vars.TeamsArray) for (const h of t.Hedgehogs) h.BotLevel = 1
    waitTurn()
    runUntil(() => vars.TurnTimeLeft < vars.cHedgehogTurnTime - 60)
    const live = curGear()
    const snap = structuredClone(makeSnapshot(live, landState.Land.slice()))
    const liveX = live.X
    const direct = BeginThink(live)
    // test only: clobbers this process' engine globals like the worker does with its own
    const Me = applySnapshot(snap)
    expect(Me).not.toBe(live)
    expect(Me.X).toEqual(liveX)
    expect(vars.CurrentHedgehog?.Gear).toBe(Me)
    const viaSnap = BeginThink(Me)
    expect(picks(direct)).toEqual([TAmmoType.amBazooka])
    expect(picks(viaSnap)).toEqual([TAmmoType.amBazooka])
    expect(viaSnap?.actions.Score).toBeGreaterThan(0)
  }, 20_000) // two full Think runs; slow under full-suite load
})

// AI output vs uAIActions.pas:154 ProcessAction / :120 AddAction: actions become synced commands at
// their GameTicks; Think itself (uAI.pas) must leave synced state untouched (it only uses `random`).
import { describe, expect, it } from "vitest"
import { curGear, setupGame, waitTurn } from "../../../testing/scenario.ts"
import { stateDigest } from "../../../testing/stateDigest.ts"
import { gmAttack, gmTimer, gmWeapon } from "../../consts.ts"
import { landState } from "../../land/land.ts"
import { TAmmoType } from "../../types.ts"
import { vars } from "../../variables.ts"
import {
  AddAction,
  aia_attack,
  aia_Timer,
  aia_Weapon,
  aim_push,
  aim_release,
  newActions,
  ProcessAction,
} from "../actions.ts"
import { BeginThink } from "../ai.ts"

const fullDigest = (): string => {
  const gears: string[] = []
  for (let g = vars.GearsList; g; g = g.NextGear) {
    gears.push(`${g.State}/${g.Message}/${g.MsgParam}/${g.Angle}/${g.Timer}/${g.Power}`)
  }
  let land = 0
  for (const v of landState.Land) land = (land * 31 + v) | 0
  const hh = vars.CurrentHedgehog
  return [
    stateDigest(),
    gears.join(" "),
    land,
    vars.GameTicks,
    vars.CheckSum,
    hh?.CurAmmoType,
    vars.CurAmmoGear?.uid,
  ].join("\n")
}

describe("AI synced output", () => {
  it("Think leaves synced state, RNG and Land untouched", { timeout: 60_000 }, () => {
    setupGame("aisync", 10)
    for (const t of vars.TeamsArray) for (const h of t.Hedgehogs) h.BotLevel = 1
    waitTurn()
    const before = fullDigest()
    const r = BeginThink(curGear())
    expect(r?.actions.Count).toBeGreaterThan(0)
    expect(fullDigest()).toBe(before)
  })

  it("actions run as Rand commands at GameTicks + accumulated deltas", () => {
    setupGame("aisync")
    waitTurn()
    const T = 5000
    vars.GameTicks = T
    vars.CheckSum = 0
    const A = newActions()
    AddAction(A, aia_Weapon, TAmmoType.amBazooka, 0) // first: Time = GameTicks + delta
    AddAction(A, aia_Timer, 3, 0)
    AddAction(A, aia_attack, aim_push, 50)
    AddAction(A, aia_attack, aim_release, 10)
    const g = curGear()
    g.Message = 0
    ProcessAction(A, g)
    // "/setweap x" (07 73 65 74 ^ 1 ^ T) then "timer 3" (05 74 69 6D ^ 1 ^ T); +attack is not Rand
    expect(vars.CheckSum).toBe(0x02_07_0c_19)
    expect([A.Pos, g.MsgParam, g.Message & (gmWeapon | gmTimer)]).toEqual([
      2,
      3,
      gmWeapon | gmTimer,
    ])
    vars.GameTicks = T + 49
    ProcessAction(A, g)
    expect(g.Message & gmAttack).toBe(0)
    vars.GameTicks = T + 50
    ProcessAction(A, g)
    expect(g.Message & gmAttack).not.toBe(0)
    vars.GameTicks = T + 59 // release delta counts from the tick its predecessor ran
    ProcessAction(A, g)
    expect(A.Pos).toBe(3)
    vars.GameTicks = T + 60
    ProcessAction(A, g)
    expect([A.Pos, g.Message & gmAttack]).toEqual([4, 0])
  })
})

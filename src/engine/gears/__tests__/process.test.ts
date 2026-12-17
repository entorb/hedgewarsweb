// uGears.pas game-flag flow: GearByUID, gfInvulnerable, gfResetHealth, gfKing, gfInfAttack,
// gfDivideTeams spawn sections/sort, air mines. Expected values derived from the Pascal routines.
import { describe, expect, it } from "vitest"
import { curGear, runUntil, setupGame, setupTeams, waitTurn } from "../../../testing/scenario.ts"
import {
  cMaxHHIndex,
  gfDivideTeams,
  gfInfAttack,
  gfInvulnerable,
  gfKing,
  gfResetHealth,
  gstAttacked,
  gstChooseTarget,
} from "../../consts.ts"
import { hwRound } from "../../fixed.ts"
import { _0 } from "../../fixedConsts.ts"
import { landState } from "../../land/land.ts"
import { InitTeams, teamsState } from "../../teams.ts"
import { TAmmoType, TGearType, THogEffect } from "../../types.ts"
import { vars } from "../../variables.ts"
import type { TGear, THedgehog, TTeam } from "../gear.ts"
import { AddGear } from "../list.ts"
import { GearByUID } from "../process.ts"

const flags = (f: number): string[] => [`e$gmflags ${f}`]
const team = (name: string): TTeam => vars.TeamsArray.find((t) => t.TeamName === name) as TTeam
const hogs = (name: string): THedgehog[] => team(name).Hedgehogs.filter((h) => h.Gear)
const xs = (name: string): number[] => hogs(name).map((h) => hwRound((h.Gear as TGear).X))

function nextTurn(): void {
  const hh = vars.CurrentHedgehog
  vars.TurnTimeLeft = 0
  runUntil(() => vars.CurrentHedgehog !== hh && vars.TurnTimeLeft > 0)
  waitTurn()
}

describe("GearByUID (uGears.pas:1273)", () => {
  it("returns nil for uid 0 and unknown uids, caches hits in lastGearByUID", () => {
    setupGame("uid")
    const g = AddGear(100, 100, TGearType.gtGrenade, 0, _0, _0, 0)
    expect(GearByUID(0)).toBeNull()
    expect(GearByUID(g.uid + 1000)).toBeNull()
    expect(GearByUID(g.uid)).toBe(g)
    expect(vars.lastGearByUID).toBe(g)
  })
})

describe("AddMiscGears", () => {
  it("gfInvulnerable sets heInvulnerable on all cMaxHHIndex+1 slots of every team", () => {
    setupGame("inv", 45, undefined, flags(gfInvulnerable))
    for (const t of vars.TeamsArray.slice(0, vars.TeamsCount)) {
      expect(t.Hedgehogs).toHaveLength(cMaxHHIndex + 1)
      for (const hh of t.Hedgehogs) expect(hh.Effects[THogEffect.heInvulnerable]).toBe(1)
    }
  })

  it("places cAirMines air mines in free air (uGears.pas:803)", () => {
    setupGame("airmines", 45, undefined, ["e$airmines 3"])
    const mines: TGear[] = []
    for (let g = vars.GearsList; g !== null; g = g.NextGear) {
      if (g.Kind === TGearType.gtAirMine) mines.push(g)
    }
    expect(mines).toHaveLength(3)
    for (const m of mines) {
      const x = hwRound(m.X)
      const y = hwRound(m.Y)
      // CheckLandValue: points outside the land array count as free (no border: ±200 px margin)
      const inside = x >= 0 && x < landState.LAND_WIDTH && y >= 0 && y < landState.LAND_HEIGHT
      expect(inside ? landState.Land[y * landState.LAND_WIDTH + x] : 0).toBe(0)
    }
  })
})

describe("EndTurnCleanup gfResetHealth (uGears.pas:673)", () => {
  it("restores Health to InitialHealth at turn end", () => {
    setupGame("reset", 45, undefined, flags(gfResetHealth))
    waitTurn()
    const g = curGear()
    g.Health = 60
    nextTurn()
    expect(g.Health).toBe(100)
    expect(g.Hedgehog?.InitialHealth).toBe(100)
  })
})

describe("gfKing", () => {
  it("lonely king loses 5 HP per HealthMachine (uGears.pas:191)", () => {
    setupGame("king", 45, undefined, flags(gfKing))
    waitTurn()
    const [king, minion] = hogs("Red") as [THedgehog, THedgehog]
    expect(king.King).toBe(true)
    expect(team("Red").hasKing).toBe(true)
    expect(king.Hat).toBe("crown")
    // th = 200, hwRound(200 * 0.375) = 75 < 100: health unchanged
    expect(king.Gear?.Health).toBe(100)
    expect(minion.King).toBe(false)
    const mg = minion.Gear as TGear
    mg.Damage = mg.Health
    nextTurn()
    runUntil(() => (king.Gear as TGear).Health < 100)
    expect(king.Gear?.Health).toBe(95)
  })

  it("minions die when their king is gone (uGears.pas:119, CheckMinionsDie)", () => {
    setupGame("minions", 45, undefined, flags(gfKing))
    waitTurn()
    const blue = vars.CurrentTeam?.TeamName === "Red" ? "Blue" : "Red"
    const [king, minion] = hogs(blue) as [THedgehog, THedgehog]
    ;(king.Gear as TGear).Damage = 100
    vars.TurnTimeLeft = 0
    runUntil(() => team(blue).hasKing === false)
    runUntil(() => minion.Gear === null || minion.Gear.Health === 0)
    runUntil(() => vars.GameOver)
    expect(minion.Gear?.Health ?? 0).toBe(0)
  })

  it("InitTeams buffs the king to hwRound(th * 0.375) when higher (uTeams.pas:597)", () => {
    setupGame("kingbuff", 45, undefined, flags(gfKing))
    const [king, minion] = hogs("Red") as [THedgehog, THedgehog]
    ;(minion.Gear as TGear).Health = 300
    InitTeams()
    // th = 400 → 150 > 100
    expect(king.Gear?.Health).toBe(150)
    expect(king.InitialHealth).toBe(150)
    // th = 400 - 100 + 150
    expect(teamsState.MaxTeamHealth).toBe(450)
  })
})

describe("gfInfAttack infAttackStep (uGears.pas:528)", () => {
  it("clears gstAttacked every cInactDelay ticks, sets gstChooseTarget for target weapons", () => {
    setupGame("inf", 45, undefined, flags(gfInfAttack))
    waitTurn()
    const hh = vars.CurrentHedgehog as THedgehog
    const g = curGear()
    hh.CurAmmoType = TAmmoType.amAirAttack
    g.State |= gstAttacked
    vars.isCursorVisible = false
    const n = runUntil(() => (g.State & gstAttacked) === 0, vars.cInactDelay * 2 + 2)
    expect(n).toBeLessThanOrEqual(vars.cInactDelay + 1)
    expect(g.State & gstChooseTarget).not.toBe(0)
    expect(vars.isCursorVisible).toBe(true)
    expect(vars.CurrentHedgehog).toBe(hh)
  })
})

describe("AssignHHCoords gfDivideTeams", () => {
  it("2 clans: sections left/right, facing inwards (uGears.pas:1003)", () => {
    setupGame("divide", 45, undefined, flags(gfDivideTeams))
    const mid = landState.leftX + Math.trunc(landState.playWidth / 2)
    const left = vars.SpawnClansArray[0]?.Teams[0]?.TeamName as string
    const right = vars.SpawnClansArray[1]?.Teams[0]?.TeamName as string
    for (const x of xs(left)) expect(x).toBeLessThan(mid)
    for (const x of xs(right)) expect(x).toBeGreaterThanOrEqual(mid)
    for (const h of hogs(left)) expect(h.Gear?.dX.isNegative).toBe(false)
    for (const h of hogs(right)) expect(h.Gear?.dX.isNegative).toBe(true)
    for (const h of [...hogs(left), ...hogs(right)]) expect(h.Gear?.Pos).toBeLessThan(49)
  })

  it("3 clans: SortHHsByClan orders hog X by spawn clan (uGears.pas:908)", () => {
    setupTeams("sort", flags(gfDivideTeams), [
      ["Red", 0xff_00_00, 2],
      ["Blue", 0x00_00_ff, 2],
      ["Green", 0x00_ff_00, 2],
    ])
    const order = vars.SpawnClansArray.slice(0, 3).map((c) => c?.Teams[0]?.TeamName as string)
    for (let i = 1; i < 3; i++) {
      expect(Math.max(...xs(order[i - 1] as string))).toBeLessThanOrEqual(
        Math.min(...xs(order[i] as string)),
      )
    }
  })
})

// uTeams.pas turn order: tag team, hog/king placement, frozen clans, TeamGoneEffect, InitTeams king.
// Expected sequences traced by hand through SwitchHedgehog/AfterSwitchHedgehog (uTeams.pas:187-440).
import { describe, expect, it } from "vitest"
import { curGear, run, runUntil, setupGame, setupTeams, waitTurn } from "../../testing/scenario.ts"
import { ParseCommand } from "../commands.ts"
import { gfKing, gfPlaceHog, gfTagTeam, gstHHDriven, gstHHGone } from "../consts.ts"
import type { THedgehog, TTeam } from "../gears/gear.ts"
import { TeamGoneEffect, TeamSize } from "../teams.ts"
import { THogEffect } from "../types.ts"
import { vars } from "../variables.ts"

const flags = (f: number): string[] => [`e$gmflags ${f}`]
const team = (name: string): TTeam => vars.TeamsArray.find((t) => t.TeamName === name) as TTeam
const cur = (): THedgehog => vars.CurrentHedgehog as THedgehog

// ends the current turn (skip or time out) and returns [team, hog name, TurnTimeLeft] of the next
function next(skip = false): [string, string, number] {
  const hh = vars.CurrentHedgehog
  if (skip) {
    ParseCommand("/skip")
  } else {
    vars.TurnTimeLeft = 0
  }
  runUntil(() => vars.CurrentHedgehog !== hh)
  return [cur().Team.TeamName, cur().Name, vars.TurnTimeLeft]
}

// TurnTimeLeft is set by AfterSwitchHedgehog and only ticks down after ReadyTimeLeft
const firstTurn = (): number => runUntil(() => vars.TurnTimeLeft > 0)

describe("gfTagTeam (uTeams.pas:238 nextClanIndex, :434 TagTurnTimeLeft)", () => {
  it("teams of a clan alternate the lead and share the clan's turn time", () => {
    setupTeams("tag", flags(gfTagTeam), [
      ["Red", 0xff_00_00, 1],
      ["Red2", 0xff_00_00, 1],
      ["Blue", 0x00_00_ff, 1],
    ])
    waitTurn()
    // AddTeam leaves CurrentTeam = Blue (uTeams.pas:557); first switch: clan 0 CurrTeam 0 → 1
    expect(cur().Team.TeamName).toBe("Red2")
    const order: string[] = ["Red2"]
    const got: number[] = []
    const want: number[] = []
    for (let i = 0; i < 8; i++) {
      waitTurn()
      run(500)
      const left = vars.TurnTimeLeft
      const [name, , t] = next(true)
      order.push(name)
      // follow-up team of the same clan continues with the skipped team's time; skipFlag is
      // applied after the tick's TurnTimeLeft decrement (uGears.pas:607)
      const shared = name.startsWith("Red") && order.at(-2)?.startsWith("Red") === true
      got.push(t)
      want.push(shared ? left - 1 : 45_000)
    }
    expect(got).toEqual(want)
    // TagTeamIndex starts at 0; Pred(0) mod 2 = 1 (LongWord wrap) moves the lead each round
    expect(order).toEqual(["Red2", "Red", "Blue", "Red", "Red2", "Blue", "Red2", "Red", "Blue"])
  })
})

describe("placement phases (uTeams.pas:192 finishPlacing, :340 endPlacement, :425)", () => {
  it("gfPlaceHog: 15 s per unplaced hog, then normal turns", () => {
    setupGame("place", 45, undefined, flags(gfPlaceHog))
    firstTurn()
    expect(vars.PlacingHogs).toBe(true)
    expect(cur().Unplaced).toBe(true)
    expect(vars.TurnTimeLeft).toBe(15_000)
    const seen = [next(), next(), next()]
    for (const [, , t] of seen) expect(t).toBe(15_000)
    const [, , t] = next()
    expect(vars.PlacingHogs).toBe(false)
    expect(t).toBe(45_000)
    for (const tm of vars.TeamsArray) for (const h of tm.Hedgehogs) expect(h.Unplaced).toBe(false)
    for (const c of vars.ClansArray) expect(c.TurnNumber).toBe(1 - Number(c !== cur().Team.Clan))
  })

  it("gfKing: kings placed first with full turn time", () => {
    setupGame("placeking", 45, undefined, flags(gfKing))
    firstTurn()
    expect(vars.PlacingKings).toBe(true)
    expect(cur().King && cur().UnplacedKing).toBe(true)
    expect(vars.TurnTimeLeft).toBe(45_000)
    next()
    expect(cur().King && cur().UnplacedKing).toBe(true)
    expect(vars.TurnTimeLeft).toBe(45_000)
    next()
    expect(vars.PlacingKings).toBe(false)
    for (const tm of vars.TeamsArray)
      for (const h of tm.Hedgehogs) expect(h.UnplacedKing).toBe(false)
  })
})

describe("frozen clan (uTeams.pas:303 thaw)", () => {
  it("skips a fully frozen clan, thaws 50000 per pass down to 255", () => {
    setupGame("frozen")
    waitTurn()
    const enemy = cur().Team.TeamName === "Red" ? "Blue" : "Red"
    const own = cur().Team.TeamName
    const hogs = team(enemy).Hedgehogs.slice(0, 2)
    for (const h of hogs) h.Effects[THogEffect.heFrozen] = 100_000
    const clan = team(enemy).Clan
    const tn = clan?.TurnNumber ?? 0
    expect(next()[0]).toBe(own)
    for (const h of hogs) expect(h.Effects[THogEffect.heFrozen]).toBe(50_000)
    // skipped turn counts (inc TurnNumber in the thaw branch)
    expect(clan?.TurnNumber).toBe(tn + 1)
    expect(next()[0]).toBe(enemy)
    for (const h of hogs) expect(h.Effects[THogEffect.heFrozen]).toBe(255)
    expect(clan?.TurnNumber).toBe(tn + 2)
  })
})

describe("TeamGoneEffect (uTeams.pas:681), TeamSize (:617)", () => {
  it("skips up to 3 turns, then kills all hogs", () => {
    setupGame("gone")
    waitTurn()
    const t = cur().Team
    expect(TeamSize(t)).toBe(2)
    TeamGoneEffect(t)
    expect(t.skippedTurns).toBe(1)
    expect(curGear().State & gstHHDriven).toBe(0)
    t.skippedTurns = 3
    ;(t.Hedgehogs[0] as THedgehog).Effects[THogEffect.heInvulnerable] = 1
    TeamGoneEffect(t)
    for (const h of t.Hedgehogs.slice(0, 2)) {
      expect(h.Gear?.Damage).toBe(h.Gear?.Health)
      expect((h.Gear?.State ?? 0) & gstHHGone).not.toBe(0)
      expect(h.Effects[THogEffect.heInvulnerable]).toBe(0)
    }
  })
})

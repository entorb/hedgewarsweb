// Game flow scenarios (testing/scenario.ts): crates, sudden death, win, switcher, ammo stores, flower.
import { describe, expect, it } from "vitest"
import { formatMsg } from "../../../data/i18n.ts"
import {
  curGear,
  GROUND,
  H,
  run,
  runUntil,
  setupGame,
  waitTurn,
} from "../../../testing/scenario.ts"
import { GetAmmoEntry, SetAmmo } from "../../ammos.ts"
import { ParseCommand } from "../../commands.ts"
import {
  cHHRadius,
  gfPerHogAmmo,
  gfSharedAmmo,
  gfSwitchHog,
  gsttmpFlag,
  gstWinner,
  lfBasic,
  posCaseAmmo,
  posCaseHealth,
} from "../../consts.ts"
import { onEngineEvent } from "../../events.ts"
import { hwRound, int2hwFloat } from "../../fixed.ts"
import { _0 } from "../../fixedConsts.ts"
import { landState } from "../../land/land.ts"
import type { GameStats } from "../../stats.ts"
import { TAmmoType, TGameState, TGearType, TSound } from "../../types.ts"
import { vars } from "../../variables.ts"
import type { TGear, THedgehog, TTeam } from "../gear.ts"
import { AddGear } from "../list.ts"

const gears = (kind: TGearType): TGear[] => {
  const r: TGear[] = []
  for (let g = vars.GearsList; g !== null; g = g.NextGear) if (g.Kind === kind) r.push(g)
  return r
}

// ends the current turn and waits for the next hog
function nextTurn(): void {
  const hh = vars.CurrentHedgehog
  vars.TurnTimeLeft = 0
  runUntil(() => vars.CurrentHedgehog !== hh && vars.TurnTimeLeft > 0)
  waitTurn()
}

// a resting crate `dist` px right of the current hog (Pascal SpawnBoxOfSmth fields)
function crateNextToHog(pos: number, dist = 30): TGear {
  const g = curGear()
  g.X = int2hwFloat(300)
  g.Y = int2hwFloat(GROUND - cHHRadius)
  const c = AddGear(300 + dist, GROUND - 16, TGearType.gtCase, 0, _0, _0, 0)
  c.Pos = pos
  return c
}

describe("crates", () => {
  it("SpawnBoxOfSmth drops a crate between turns (cCaseFactor 1), FollowGear on it", () => {
    setupGame("crate-spawn")
    waitTurn()
    vars.cCaseFactor = 1
    vars.cHealthCaseProb = 100
    nextTurn()
    const [c] = gears(TGearType.gtCase)
    expect(c?.Pos).toBe(posCaseHealth)
    expect(c?.Health).toBe(vars.cHealthCaseAmount)
    expect(vars.FollowGear === c || vars.FollowGear === curGear()).toBe(true)
  })

  it("cCaseFactor 0 never spawns crates", () => {
    setupGame("crate-none")
    waitTurn()
    vars.cCaseFactor = 0
    // the machine also runs stSpawn before the first turn (default cCaseFactor 5)
    const n = gears(TGearType.gtCase).length
    nextTurn()
    nextTurn()
    expect(gears(TGearType.gtCase)).toHaveLength(n)
  })

  it("walking into a health crate heals the hog and removes the crate", () => {
    setupGame("crate-health")
    waitTurn()
    const c = crateNextToHog(posCaseHealth)
    c.Health = 25
    curGear().Health = 50
    ParseCommand("+right")
    runUntil(() => gears(TGearType.gtCase).length === 0, 5000)
    ParseCommand("-right")
    expect(curGear().Health).toBe(75)
    expect(curGear().Hedgehog?.Team.TeamHealth).toBe(175)
  })

  it("ammo crate content is rolled on pickup by gtAddAmmo (GetAmmo weights)", () => {
    setupGame("crate-ammo")
    waitTurn()
    const hh = vars.CurrentHedgehog as THedgehog
    for (const z of vars.Ammoz) z.Probability = 0
    const dyn = vars.Ammoz[TAmmoType.amDynamite] as (typeof vars.Ammoz)[number]
    dyn.Probability = 100
    SetAmmo(hh, TAmmoType.amDynamite, 0)
    const crate = crateNextToHog(posCaseAmmo)
    ParseCommand("+right")
    runUntil(() => gears(TGearType.gtAddAmmo).length === 1, 5000)
    ParseCommand("-right")
    run(1) // gmDestroy deletes the crate on its next step
    expect(gears(TGearType.gtCase)).not.toContain(crate)
    runUntil(() => gears(TGearType.gtAddAmmo).length === 0, 500)
    expect(GetAmmoEntry(hh, TAmmoType.amDynamite).Count).toBe(dyn.NumberInCase)
  })
})

describe("sudden death", () => {
  it("starts after cSuddenDTurns rounds, then drains health and raises the water", () => {
    setupGame("sd")
    waitTurn()
    vars.cSuddenDTurns = 1
    vars.cCaseFactor = 0
    const hogs = vars.TeamsArray.flatMap((t) =>
      t.Hedgehogs.flatMap((h) => (h.Gear ? [h.Gear] : [])),
    )
    let turns = 0
    while (!vars.SuddenDeath) {
      nextTurn()
      turns++
    }
    // TotalRoundsPre starts at -1 and counts switches to the last clan: SD ends turn 4
    expect(turns).toBe(4)
    // stHealth: every hog loses cHealthDecrease between turns, from the SD turn on
    const d = vars.cHealthDecrease
    for (const g of hogs) expect(g.Health).toBe(100 - d)
    nextTurn()
    for (const g of hogs) expect(g.Health).toBe(100 - 2 * d)
    // water starts rising once TotalRoundsPre passes cSuddenDTurns (gtWaterUp, cWaterRise px)
    nextTurn()
    runUntil(() => landState.cWaterLine < H, 30_000)
    runUntil(
      () => vars.bDuringWaterRise === false && gears(TGearType.gtWaterUp).length === 0,
      30_000,
    )
    expect(landState.cWaterLine).toBe(H - vars.cWaterRise)
  })
})

describe("win detection", () => {
  it("last clan standing wins: winner state, finish timer, then gsExit", () => {
    setupGame("win")
    waitTurn()
    vars.cCaseFactor = 0
    const loser = (vars.CurrentHedgehog as THedgehog).Team
    for (const hh of loser.Hedgehogs) if (hh.Gear) hh.Gear.Damage = 1000
    let stats: GameStats | null = null
    const off = onEngineEvent((e) => {
      if (e.type === "gameStats") stats = e.stats
    })
    vars.TurnTimeLeft = 0
    runUntil(() => vars.GameOver, 20_000)
    off()
    expect(loser.TeamHealth).toBe(0)
    const winner = vars.TeamsArray.find((t) => t !== loser) as TTeam
    const states = winner.Hedgehogs.flatMap((hh) => (hh.Gear ? [hh.Gear.State] : []))
    expect([...new Set(states)]).toEqual([gstWinner])
    expect(gears(TGearType.gtATFinishGame)).toHaveLength(1)
    // SendStats: survivors rank 1, the dead clan next; kill total award
    const st = stats as GameStats | null
    expect(st?.result && formatMsg(st.result)).toBe(`${winner.TeamName} wins!`)
    expect(st?.ranks.map((r) => [r.rank, r.team])).toEqual([
      [1, winner.TeamName],
      [2, loser.TeamName],
    ])
    expect(st?.awards.map(formatMsg)).toContain(
      "A total of 2 hedgehog(s) were killed during this round.",
    )
    runUntil(() => vars.GameState === TGameState.gsExit, 20_000)
  })

  it("turnStart fires per turn so the stats health graph gets >= 2 samples", () => {
    setupGame("health-samples")
    waitTurn()
    let turns = 0
    const off = onEngineEvent((e) => {
      if (e.type === "turnStart") turns++
    })
    nextTurn()
    off()
    expect(turns).toBe(1)
  })

  it("both clans dead at once is a draw", () => {
    setupGame("draw")
    waitTurn()
    vars.cCaseFactor = 0
    for (const t of vars.TeamsArray)
      for (const hh of t.Hedgehogs) if (hh.Gear) hh.Gear.Damage = 1000
    vars.TurnTimeLeft = 0
    runUntil(() => vars.GameOver, 20_000)
    for (const c of vars.ClansArray) expect(c.ClanHealth).toBe(0)
  })
})

describe("TurnReaction", () => {
  it("skipped turn: coward voice and caption", () => {
    setupGame("react")
    waitTurn()
    run(100)
    const sounds: TSound[] = []
    const off = onEngineEvent((e) => {
      if (e.type === "sound") sounds.push(e.snd)
    })
    ParseCommand("/skip")
    const hh = vars.CurrentHedgehog
    runUntil(() => vars.CurrentHedgehog !== hh)
    off()
    expect(sounds).toContain(TSound.sndCoward)
  })
})

describe("hog switcher", () => {
  it("gfSwitchHog: switcher at turn start, `switch` hands control to the teammate", () => {
    setupGame("switch")
    waitTurn()
    landState.GameFlags |= gfSwitchHog
    nextTurn()
    expect(vars.CurAmmoGear?.Kind).toBe(TGearType.gtSwitcher)
    const team = vars.CurrentTeam
    const first = vars.CurrentHedgehog
    ParseCommand("switch")
    run(2)
    expect(vars.CurrentTeam).toBe(team)
    expect(vars.CurrentHedgehog).not.toBe(first)
    expect(vars.FollowGear).toBe(vars.CurrentHedgehog?.Gear)
    // any other key ends switching
    ParseCommand("+right")
    run(2)
    ParseCommand("-right")
    expect(vars.CurAmmoGear).toBeNull()
  })
})

describe("ammo stores", () => {
  const storeOf = (t: number, h: number) => vars.TeamsArray[t]?.Hedgehogs[h]?.Ammo

  it("default: one store per team, hogs of a team share it", () => {
    setupGame("store")
    expect(storeOf(0, 0)).toBe(storeOf(0, 1))
    expect(storeOf(0, 0)).not.toBe(storeOf(1, 0))
  })

  it("gfPerHogAmmo: each hog gets its own store", () => {
    setupGame("store-hog", 45, undefined, [`e$gmflags ${gfPerHogAmmo}`])
    expect(storeOf(0, 0)).not.toBe(storeOf(0, 1))
  })

  it("gfSharedAmmo: hogs use their clan's store", () => {
    setupGame("store-clan", 45, undefined, [`e$gmflags ${gfSharedAmmo}`])
    expect(storeOf(0, 0)).toBe(storeOf(0, 1))
    const wrong = vars.TeamsArray.flatMap((t) =>
      t.Hedgehogs.filter((hh) => hh.Gear && hh.AmmoStore !== t.Clan?.ClanIndex),
    )
    expect(wrong).toHaveLength(0)
  })
})

describe("spawn flower", () => {
  it("hogs without a free spot get a hole and stand on a flower (sprTargetBee)", () => {
    setupGame("flower", 45, () => lfBasic)
    const { Land, LAND_WIDTH } = landState
    for (const t of vars.TeamsArray) {
      for (const hh of t.Hedgehogs) {
        const g = hh.Gear
        if (!g) continue
        expect(g.State & gsttmpFlag).toBe(0)
        const x = hwRound(g.X)
        const y = hwRound(g.Y)
        expect((Land[y * LAND_WIDTH + x] as number) & lfBasic).toBe(0) // carved (CI bits stay)
        // flower center is 16 + Radius below the hog
        let solid = 0
        for (let dy = 1; dy <= 32; dy++)
          if (((Land[(y + g.Radius + dy) * LAND_WIDTH + x] as number) & lfBasic) !== 0) solid++
        expect(solid).toBeGreaterThan(0)
      }
    }
  })
})

describe("target", () => {
  it("doStepTarget: sndWarp + spawn Y in Angle, appears, Tag 1→2, deletes at Timer 0", () => {
    setupGame("target")
    waitTurn()
    let warps = 0
    const off = onEngineEvent((e) => {
      if (e.type === "sound" && e.snd === TSound.sndWarp) warps++
    })
    const t = AddGear(600, GROUND - 16, TGearType.gtTarget, 0, _0, _0, 0)
    run(1)
    expect(warps).toBe(1)
    expect(t.Angle).toBe(GROUND - 16)
    // doStepCase's spawn timer also counts: +2 per tick below 1000, then +1 up to 1833
    run(499)
    expect(t.Timer).toBe(1000)
    run(1000)
    off()
    expect(warps).toBe(1)
    expect(t.Timer).toBe(1833)
    t.Tag = 1
    run(1)
    expect(t.Tag).toBe(2)
    // Pascal quirk: doStepCase re-increments below 1833, so the countdown stalls (Lua SetTimer ends it)
    run(100)
    expect(t.Timer).toBe(1833)
    t.Timer = 1
    run(1)
    expect(gears(TGearType.gtTarget)).toContain(t)
    t.Timer = 0
    run(1)
    expect(gears(TGearType.gtTarget)).not.toContain(t)
  })
})

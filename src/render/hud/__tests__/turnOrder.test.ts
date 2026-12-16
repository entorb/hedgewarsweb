import { describe, expect, it } from "vitest"
import { turnOrder } from "../turnOrder.ts"

interface TestTeam {
  TeamName: string
  TeamHealth: number
  Clan: TestClan | null
  Hedgehogs: { Gear: unknown | null }[]
}
interface TestClan {
  ClanIndex: number
  CurrTeam: number
  TeamsNumber: number
  Teams: (TestTeam | null)[]
}

const mkTeam = (name: string, cl: TestClan): TestTeam => ({
  TeamName: name,
  TeamHealth: 100,
  Clan: cl,
  Hedgehogs: [{ Gear: {} }],
})

const mkClan = (index: number, curr: number): TestClan => ({
  ClanIndex: index,
  CurrTeam: curr,
  TeamsNumber: 2,
  Teams: [],
})

// two clans of two teams each: A0, A1 in clan 0, B0, B1 in clan 1
const setup = (): { teams: TestTeam[]; a: TestClan; b: TestClan } => {
  const a = mkClan(0, 1)
  const b = mkClan(1, 0)
  const [a0, a1, b0, b1] = [mkTeam("A0", a), mkTeam("A1", a), mkTeam("B0", b), mkTeam("B1", b)]
  a.Teams = [a0, a1]
  b.Teams = [b0, b1]
  return { teams: [a0, a1, b0, b1], a, b }
}

const names = (ts: { TeamName: string }[]): string[] => ts.map((t) => t.TeamName)

describe("turnOrder", () => {
  it("rotates clans and teams from a non-first team", () => {
    const { teams } = setup()
    // A1 is playing (clan 0 CurrTeam 1), clan 1 last played B0: next is B1, then A0, then B0
    expect(names(turnOrder(teams, teams[1] as TestTeam))).toEqual(["A1", "B1", "A0", "B0"])
  })

  it("skips teams without hogs or health", () => {
    const { teams } = setup()
    const dead = teams[3] as TestTeam
    const gone = teams[2] as TestTeam
    dead.TeamHealth = 0
    gone.Hedgehogs = [{ Gear: null }]
    expect(names(turnOrder(teams, teams[1] as TestTeam))).toEqual(["A1", "A0"])
  })

  it("is empty without a current team", () => {
    const { teams } = setup()
    expect(turnOrder(teams, null)).toEqual([])
  })
})

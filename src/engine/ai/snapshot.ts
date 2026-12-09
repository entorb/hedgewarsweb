// AI worker protocol: the engine state Think reads, as structured-clone data. makeSnapshot runs on
// the main thread, applySnapshot rebuilds it as the worker's own engine globals (its own module
// instances), so the ported AI code runs unchanged there. Land is a copy sent as transferable.
import { TClan, TGear, TTeam } from "../gears/gear.ts"
import { landState } from "../land/land.ts"
import { vars } from "../variables.ts"
import { aiMisc } from "./misc.ts"

const varKeys = [
  "GameTicks",
  "TurnTimeLeft",
  "cHedgehogTurnTime",
  "cGravity",
  "cGravityf",
  "cWindSpeed",
  "cDamageModifier",
  "cDamagePercent",
  "cMineDudPercent",
  "cVampiric",
  "isInMultiShoot",
  "ClansCount",
] as const
type VarSnap = Pick<typeof vars, (typeof varKeys)[number]>

const landKeys = [
  "LAND_WIDTH",
  "LAND_HEIGHT",
  "cWaterLine",
  "leftX",
  "rightX",
  "WorldEdge",
  "GameFlags",
] as const
type LandSnap = Pick<typeof landState, (typeof landKeys)[number] | "Land">

type HogSnap = Pick<
  TTeam["Hedgehogs"][number],
  "BotLevel" | "CurAmmoType" | "MultiShootAttacks" | "Effects" | "Ammo" | "King"
> & { gear: number }

interface TeamSnap {
  clan: number
  TeamName: string
  hasGone: boolean
  CurrHedgehog: number
  HedgehogsNumber: number
  hogs: HogSnap[]
}

export interface AISnapshot {
  land: LandSnap
  vars: VarSnap
  clans: { ClanIndex: number; TurnNumber: number }[]
  teams: TeamSnap[]
  gears: Record<string, unknown>[] // gear fields; `hh` = [team, hog] index or null
  me: number
  curTeam: number
  curAmmoGear: number
  ai: AIMemory
}

// AI unit globals that outlive a think: last seen explosion (set by ProcessAction on the main
// thread) and walk bonuses (pits/water found by HHGo, read by the next retreat FillBonuses)
export interface AIMemory {
  KnownExplosion: typeof aiMisc.KnownExplosion
  walkbonuses: typeof aiMisc.walkbonuses
}

export const getAIMemory = (): AIMemory => ({
  KnownExplosion: { ...aiMisc.KnownExplosion },
  walkbonuses: {
    Count: aiMisc.walkbonuses.Count,
    ar: aiMisc.walkbonuses.ar.slice(0, aiMisc.walkbonuses.Count),
  },
})

export function setAIMemory(m: AIMemory): void {
  Object.assign(aiMisc.KnownExplosion, m.KnownExplosion)
  aiMisc.walkbonuses.Count = m.walkbonuses.Count
  aiMisc.walkbonuses.ar = m.walkbonuses.ar
}

// gear references are rebuilt from indices; Data (handler scratch) is never read by the AI
const refKeys = new Set([
  "NextGear",
  "PrevGear",
  "doStep",
  "LastDamage",
  "Hedgehog",
  "LinkedGear",
  "Data",
])

const isPlain = (v: unknown): boolean =>
  typeof v !== "object" ||
  v === null ||
  Object.values(v as object).every((x) => typeof x !== "object" && typeof x !== "function")

function gearData(g: TGear, hh: [number, number] | null): Record<string, unknown> {
  const d: Record<string, unknown> = { hh }
  for (const [k, v] of Object.entries(g)) {
    if (!refKeys.has(k) && typeof v !== "function" && isPlain(v))
      d[k] = typeof v === "object" && v !== null ? { ...v } : v
  }
  return d
}

function hogIndex(teams: TTeam[]): Map<TGear, [number, number]> {
  const m = new Map<TGear, [number, number]>()
  teams.forEach((t, ti) => {
    t.Hedgehogs.forEach((h, hi) => {
      if (h.Gear) m.set(h.Gear, [ti, hi])
    })
  })
  return m
}

// Land: the caller's copy of landState.Land (the worker thinker fills it in chunks afterwards)
export function makeSnapshot(Me: TGear, Land: typeof landState.Land): AISnapshot {
  const teams = vars.TeamsArray.slice(0, vars.TeamsCount)
  const hogs = hogIndex(teams)
  const gears: TGear[] = []
  for (let g = vars.GearsList; g !== null; g = g.NextGear) gears.push(g)
  const ix = new Map(gears.map((g, i) => [g, i]))
  const clans = vars.ClansArray.slice(0, vars.ClansCount)
  const land = Object.fromEntries(landKeys.map((k) => [k, landState[k]])) as Omit<LandSnap, "Land">
  return {
    land: { ...land, Land },
    vars: Object.fromEntries(varKeys.map((k) => [k, vars[k]])) as VarSnap,
    clans: clans.map((c) => ({ ClanIndex: c.ClanIndex, TurnNumber: c.TurnNumber })),
    teams: teams.map((t) => ({
      clan: clans.indexOf(t.Clan as TClan),
      TeamName: t.TeamName,
      hasGone: t.hasGone,
      CurrHedgehog: t.CurrHedgehog,
      HedgehogsNumber: t.HedgehogsNumber,
      hogs: t.Hedgehogs.map((h) => ({
        BotLevel: h.BotLevel,
        CurAmmoType: h.CurAmmoType,
        MultiShootAttacks: h.MultiShootAttacks,
        Effects: { ...h.Effects },
        Ammo: h.Ammo,
        King: h.King,
        gear: h.Gear ? (ix.get(h.Gear) ?? -1) : -1,
      })),
    })),
    gears: gears.map((g) => gearData(g, hogs.get(g) ?? null)),
    me: ix.get(Me) ?? -1,
    curTeam: teams.indexOf(vars.CurrentTeam as TTeam),
    curAmmoGear: vars.CurAmmoGear ? (ix.get(vars.CurAmmoGear) ?? -1) : -1,
    ai: getAIMemory(),
  }
}

function buildTeams(s: AISnapshot): TTeam[] {
  const clans = s.clans.map((c) => Object.assign(new TClan(), c))
  return s.teams.map((ts) => {
    const t = new TTeam()
    t.Clan = clans[ts.clan] ?? null
    t.TeamName = ts.TeamName
    t.hasGone = ts.hasGone
    t.CurrHedgehog = ts.CurrHedgehog
    t.HedgehogsNumber = ts.HedgehogsNumber
    ts.hogs.forEach((hs, i) => {
      const { gear: _gear, ...rest } = hs
      Object.assign(t.Hedgehogs[i] as object, rest)
    })
    return t
  })
}

// rebuilds the engine globals from a snapshot and returns the thinking hog (worker side)
export function applySnapshot(s: AISnapshot): TGear {
  const { Land, ...land } = s.land
  Object.assign(landState, land, { Land })
  landState.LAND_WIDTH_MASK = ~(land.LAND_WIDTH - 1)
  landState.LAND_HEIGHT_MASK = ~(land.LAND_HEIGHT - 1)
  Object.assign(vars, s.vars)
  const teams = buildTeams(s)
  const gears = s.gears.map(({ hh, ...d }) => {
    const g = Object.assign(new TGear(), d)
    const [ti, hi] = (hh as [number, number] | null) ?? [-1, -1]
    const h = teams[ti]?.Hedgehogs[hi]
    if (h) {
      g.Hedgehog = h
      h.Gear = g
    }
    return g
  })
  gears.forEach((g, i) => {
    g.PrevGear = gears[i - 1] ?? null
    g.NextGear = gears[i + 1] ?? null
  })
  vars.GearsList = gears[0] ?? null
  vars.TeamsArray = teams
  vars.TeamsCount = teams.length
  vars.CurrentTeam = teams[s.curTeam] ?? null
  vars.CurrentHedgehog = vars.CurrentTeam?.Hedgehogs[vars.CurrentTeam.CurrHedgehog] ?? null
  vars.CurAmmoGear = gears[s.curAmmoGear] ?? null
  setAIMemory(s.ai)
  return gears[s.me] as TGear
}

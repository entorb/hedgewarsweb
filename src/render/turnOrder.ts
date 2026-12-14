// Web addition: engine turn order from the current team onwards, for the team energy panel.
// uTeams.pas SwitchHedgehog visits one team of each clan per round; a clan's visit steps
// clan.CurrTeam by one, so the current clan is on CurrTeam and every other clan one step ahead.
// Phaser-free: the Hud passes its TTeam objects, tests pass plain objects.

export interface OrderTeam {
  readonly TeamName: string
  readonly TeamHealth: number
  readonly Clan: OrderClan | null
  readonly Hedgehogs: readonly { readonly Gear: unknown | null }[]
}

export interface OrderClan {
  readonly ClanIndex: number
  readonly CurrTeam: number
  readonly TeamsNumber: number
  readonly Teams: readonly (OrderTeam | null)[]
}

// same rule as DrawTeams: a team counts while it has health and at least one hog on the map
export const hasHogs = (t: OrderTeam): boolean =>
  t.TeamHealth > 0 && t.Hedgehogs.some((h) => h.Gear !== null)

function clansOf<T extends OrderTeam>(teams: readonly T[]): OrderClan[] {
  const clans: OrderClan[] = []
  for (const t of teams) if (t.Clan && !clans.includes(t.Clan)) clans.push(t.Clan)
  return clans.sort((a, b) => a.ClanIndex - b.ClanIndex)
}

// teams in the order they play, starting with `current`; teams without hogs are left out
// shortcut: tag-team mode keeps a clan for several turns, the list assumes one team per clan visit
export function turnOrder<T extends OrderTeam>(teams: readonly T[], current: T | null): T[] {
  if (current === null || current.Clan === null) return []
  const clans = clansOf(teams)
  const start = clans.findIndex((c) => c.ClanIndex === current.Clan?.ClanIndex)
  if (start < 0) return []
  const out: T[] = []
  const rounds = maxTeams(clans)
  for (let r = 0; r < rounds; r++)
    for (let k = 0; k < clans.length; k++)
      visit(out, clans[(start + k) % clans.length] as OrderClan, r, k === 0)
  return out
}

function maxTeams(clans: readonly OrderClan[]): number {
  let n = 0
  for (const c of clans) n = Math.max(n, c.TeamsNumber)
  return n
}

// one clan turn: the current clan is on CurrTeam, every other clan one visit ahead
function visit<T extends OrderTeam>(
  out: T[],
  clan: OrderClan,
  round: number,
  first: boolean,
): void {
  if (round >= clan.TeamsNumber) return
  const idx = (clan.CurrTeam + (first ? 0 : 1) + round) % clan.TeamsNumber
  const t = clan.Teams[idx]
  // clan slots hold the same instances as `teams`
  if (t && hasHogs(t)) out.push(t as T)
}

// Port of uStats.pas (game statistics, TurnReaction taunts).

import { i18n } from "../data/i18n.ts"
import { cMaxHHIndex } from "./consts.ts"
import { GetEventString, TEventId } from "./eventStrings.ts"
import { AddVoice, emit, visualRandom } from "./events.ts"
import type { TClan, TGear, THedgehog, TTeam } from "./gears/gear.ts"
import { type TAmmoType, TSound } from "./types.ts"
import { vars } from "./variables.ts"

const fresh = () => ({
  DamageClan: 0,
  DamageTeam: 0,
  DamageTotal: 0,
  DamageTurn: 0,
  PoisonTurn: 0,
  PoisonClan: 0,
  PoisonTeam: 0,
  PoisonTotal: 0,
  KillsClan: 0,
  KillsTeam: 0,
  KillsSD: 0,
  Kills: 0,
  KillsTotal: 0,
  HitTargets: 0,
  AmmoUsedCount: 0,
  AmmoDamagingUsed: false,
  FirstBlood: false,
  StepFirstBlood: false,
  LeaveMeAlone: false,
  SkippedTurns: 0,
  isTurnSkipped: false,
  vpHurtSameClan: null as string | null,
  vpHurtEnemy: null as string | null,
  FinishedTurnsTotal: -1,
  TotalRoundsPre: -1, // uStats.pas:25
  TotalRoundsReal: -1,
  ClanDeathLog: [] as { Turn: number; KilledClans: TClan[] }[],
})

export const statsState = fresh()

// uStats.pas:627 initModule
export function initStats(): void {
  Object.assign(statsState, fresh())
}

// uStats.pas:82
export function HedgehogPoisoned(Gear: TGear, Attacker: THedgehog | null): void {
  const s = statsState
  const hh = Gear.Hedgehog as THedgehog
  if (Attacker?.Team.Clan === hh.Team.Clan) {
    s.vpHurtSameClan = hh.Team.voicepack
    s.PoisonClan++
    if (Attacker.Team === hh.Team) s.PoisonTeam++
  } else {
    if (!s.FirstBlood) s.StepFirstBlood = true
    s.vpHurtEnemy = hh.Team.voicepack
    s.PoisonTurn++
  }
  hh.stats.StepPoisoned = true
  s.PoisonTotal++
}

// uStats.pas:107 revenge bookkeeping for enemy damage
function trackRevenge(victim: THedgehog, Attacker: THedgehog): void {
  if (victim.RevengeHog !== null && victim.RevengeHog === Attacker && !victim.stats.StepRevenge)
    statsState.LeaveMeAlone = true
  if (Attacker.RevengeHog !== null && Attacker.RevengeHog === victim) {
    Attacker.stats.GotRevenge = true
    Attacker.stats.StepDamageRecvInRow = 0
    Attacker.RevengeHog = null
  } else {
    victim.RevengeHog = Attacker
    victim.stats.StepRevenge = true
  }
}

function countKill(Gear: TGear, victim: THedgehog, Attacker: THedgehog | null): void {
  const s = statsState
  victim.stats.StepDied = true
  s.Kills++
  s.KillsTotal++
  if (vars.bDuringWaterRise) {
    s.KillsSD++
    return
  }
  // unattributed death: counted, credited to nobody
  if (Attacker === null) return
  Attacker.stats.StepKills++
  Attacker.Team.stats.Kills++
  if (Attacker.Team.TeamName === victim.Team.TeamName) {
    Attacker.Team.stats.TeamKills++
    Attacker.Team.stats.TeamDamage += Gear.Damage
  }
  if (Gear === Attacker.Gear) Attacker.Team.stats.Suicides++
  if (Attacker.Team.Clan === victim.Team.Clan) {
    s.KillsClan++
    if (Attacker.Team === victim.Team) s.KillsTeam++
  }
}

// uStats.pas:107 attacker part
function creditAttacker(
  victim: THedgehog,
  Attacker: THedgehog,
  Damage: number,
  killed: boolean,
): void {
  const s = statsState
  if (Attacker.Team.Clan === victim.Team.Clan) s.vpHurtSameClan = victim.Team.voicepack
  else {
    if (!s.FirstBlood) s.StepFirstBlood = true
    s.vpHurtEnemy = victim.Team.voicepack
    if (!(killed || vars.bDuringWaterRise)) trackRevenge(victim, Attacker)
  }
  if (!vars.bDuringWaterRise) Attacker.stats.StepDamageGiven += Damage
}

// uStats.pas:107
export function HedgehogDamaged(
  Gear: TGear,
  Attacker: THedgehog | null,
  Damage: number,
  killed: boolean,
): void {
  const s = statsState
  const victim = Gear.Hedgehog as THedgehog
  // Pascal dereferences nil Attacker (only reachable without a current hog): skip the credit only
  if (Attacker !== null) creditAttacker(victim, Attacker, Damage, killed)
  if (!vars.bDuringWaterRise) victim.stats.StepDamageRecv += Damage
  const cur = vars.CurrentHedgehog
  if (cur?.Team.Clan === victim.Team.Clan) s.DamageClan += Damage
  if (cur?.Team === victim.Team) s.DamageTeam += Damage
  if (killed) countKill(Gear, victim, Attacker)
  s.DamageTotal += Damage
  s.DamageTurn += Damage
}

// uStats.pas:184
export function TargetHit(): void {
  statsState.HitTargets++
}

// uStats.pas:189
export function Skipped(): void {
  statsState.SkippedTurns++
  statsState.isTurnSkipped = true
}

// uStats.pas:195
export function getIsTurnSkipped(): boolean {
  return statsState.isTurnSkipped
}

// uStats.pas:200 fold the step counters of one hog into its totals
function turnStatsHog(st: THedgehog["stats"], otherClan: boolean): void {
  st.DamageRecv += st.StepDamageRecv
  st.DamageGiven += st.StepDamageGiven
  st.MaxStepDamageRecv = Math.max(st.MaxStepDamageRecv, st.StepDamageRecv)
  st.MaxStepDamageGiven = Math.max(st.MaxStepDamageGiven, st.StepDamageGiven)
  st.MaxStepKills = Math.max(st.MaxStepKills, st.StepKills)
  if (otherClan) {
    st.StepDamageRecvInRow = st.StepDamageRecv > 0 ? st.StepDamageRecvInRow + 1 : 0
    if (st.StepDamageRecvInRow >= 3) statsState.LeaveMeAlone = true
  }
}

// uStats.pas:200
export function TurnStats(): void {
  const s = statsState
  s.FinishedTurnsTotal++
  const curClan = vars.CurrentHedgehog?.Team.Clan?.ClanIndex
  for (let t = 0; t < vars.TeamsCount; t++) {
    const team = vars.TeamsArray[t]
    if (!team) continue
    for (let i = 0; i <= cMaxHHIndex; i++) {
      turnStatsHog((team.Hedgehogs[i] as THedgehog).stats, team.Clan?.ClanIndex !== curClan)
    }
  }
  const killed = vars.ClansArray.slice(0, vars.ClansCount).filter(
    (c) => c.ClanHealth === 0 && !c.DeathLogged,
  )
  for (const c of killed) c.DeathLogged = true
  if (killed.length > 0) s.ClanDeathLog.unshift({ Turn: s.FinishedTurnsTotal, KilledClans: killed })
}

// AddVoice (uSound.pas): queued voice line = sound event with the team's voicepack
const voice = (snd: TSound, vp: string | null | undefined): void => AddVoice(snd, vp ?? undefined)
const pickVoice = (snds: TSound[]): TSound => snds[visualRandom(snds.length)] as TSound
const cur = (): THedgehog => vars.CurrentHedgehog as THedgehog
const curVp = (): string | undefined => vars.CurrentTeam?.voicepack
const prevVp = (): string | undefined => vars.PreviousTeam?.voicepack

// uStats.pas:270 hog hurt, poisoned or killed itself
function reactSelfHarm(name: string): void {
  const st = cur().stats
  if (st.StepDamageGiven === st.StepDamageRecv && st.StepDamageRecv >= 1 && !st.StepDied) {
    emit({ type: "caption", text: GetEventString(TEventId.eidHurtSelf, name) })
    const i = visualRandom(3)
    if (i === 0) voice(TSound.sndStupid, prevVp())
    else voice(i === 1 ? TSound.sndBugger : TSound.sndDrat, curVp())
  } else voice(TSound.sndStupid, prevVp())
}

// uStats.pas:270 own team/clan member hurt (sacrifice counted in killsCheck)
function reactClanHarm(killsCheck: number): void {
  const s = statsState
  const vp = s.vpHurtSameClan
  if (s.DamageTurn > s.DamageClan || s.Kills - s.KillsSD > s.KillsClan) {
    if (visualRandom(2) === 0) voice(TSound.sndNutter, curVp())
    else voice(TSound.sndWatchIt, vp)
  } else if (
    visualRandom(2) === 0 &&
    (s.DamageTeam !== 0 || s.KillsTeam > killsCheck || s.PoisonTeam !== 0)
  )
    voice(TSound.sndSameTeam, vp)
  else voice(TSound.sndTraitor, vp)
}

const threats = [
  TSound.sndRegret,
  TSound.sndGonnaGetYou,
  TSound.sndIllGetYou,
  TSound.sndJustYouWait,
]

// uStats.pas:270 enemy hurt, poisoned or killed
function reactEnemyHarm(killsCheck: number): void {
  const s = statsState
  const vp = curVp()
  if (s.Kills > killsCheck + 2) voice(TSound.sndAmazing, vp)
  else if (s.Kills === killsCheck + 2)
    voice(pickVoice([TSound.sndBrilliant, TSound.sndExcellent]), vp)
  else if (s.Kills === killsCheck + 1) voice(TSound.sndEnemyDown, vp)
  else if (cur().stats.GotRevenge) {
    const fallback = { snd: pickVoice(threats), voicepack: s.vpHurtEnemy ?? undefined }
    emit({
      type: "sound",
      queued: true,
      snd: TSound.sndRevenge,
      voicepack: cur().Team.voicepack ?? undefined,
      fallback,
    })
  } else if (s.LeaveMeAlone)
    voice(pickVoice([TSound.sndCutItOut, TSound.sndLeaveMeAlone]), s.vpHurtEnemy)
  else voice(pickVoice(threats), s.vpHurtEnemy)
}

// uStats.pas:270 damaging weapon used without any effect
function reactMiss(): void {
  const snd = cur().stats.Sacrificed
    ? pickVoice([TSound.sndMissed, TSound.sndStupid, TSound.sndNutter])
    : TSound.sndMissed
  voice(snd, prevVp())
}

const enemyHarmed = (killsCheck: number): boolean =>
  cur().stats.StepDamageGiven !== 0 ||
  cur().stats.StepKills > killsCheck ||
  statsState.PoisonTurn !== 0

const missed = (killsCheck: number): boolean => {
  const s = statsState
  return (
    s.AmmoDamagingUsed &&
    s.Kills <= killsCheck &&
    s.PoisonTurn === 0 &&
    s.PoisonClan === 0 &&
    s.DamageTurn === 0 &&
    s.HitTargets === 0
  )
}

const selfHarmed = (st: THedgehog["stats"]): boolean =>
  !st.Sacrificed && (st.StepDamageRecv > 0 || st.StepPoisoned || st.StepDied)

// uStats.pas:270 first blood: first damage, poison or kill of an enemy
function firstBlood(): boolean {
  const s = statsState
  const hit = s.DamageTotal > 0 || s.KillsTotal > 0 || s.PoisonTotal > 0
  if (!(s.StepFirstBlood && !s.FirstBlood && vars.ClansCount > 1 && hit)) return false
  s.FirstBlood = true
  voice(TSound.sndFirstBlood, curVp())
  return true
}

// uStats.pas:270 end-of-turn taunt (all random() calls are unsynced)
export function TurnReaction(): void {
  const s = statsState
  if (s.FinishedTurnsTotal === 0) return
  const hh = cur()
  hh.stats.FinishedTurns++
  const killsCheck = s.KillsSD + (hh.stats.Sacrificed ? 1 : 0)
  if (firstBlood()) return
  if (selfHarmed(hh.stats)) reactSelfHarm(hh.Name)
  else if (s.DamageClan !== 0 || s.KillsClan > killsCheck || s.PoisonClan !== 0)
    reactClanHarm(killsCheck)
  else if (enemyHarmed(killsCheck)) reactEnemyHarm(killsCheck)
  else if (missed(killsCheck)) reactMiss()
  else if (s.AmmoUsedCount > 0 && !s.isTurnSkipped) {
    // timeout: no reaction
  } else if (s.isTurnSkipped && !vars.PlacingHogs && !vars.PlacingKings) {
    voice(TSound.sndCoward, prevVp())
    emit({ type: "caption", text: GetEventString(TEventId.eidTurnSkipped, hh.Name) })
  }
}

// uStats.pas:400
export function TurnStatsReset(): void {
  for (let t = 0; t < vars.TeamsCount; t++) {
    for (const hh of vars.TeamsArray[t]?.Hedgehogs ?? []) {
      Object.assign(hh.stats, {
        StepKills: 0,
        StepDamageRecv: 0,
        StepDamageGiven: 0,
        StepPoisoned: false,
        StepDied: false,
        GotRevenge: false,
        StepRevenge: false,
      })
    }
  }
  Object.assign(statsState, {
    Kills: 0,
    KillsSD: 0,
    KillsClan: 0,
    KillsTeam: 0,
    DamageClan: 0,
    DamageTeam: 0,
    DamageTurn: 0,
    HitTargets: 0,
    PoisonClan: 0,
    PoisonTeam: 0,
    PoisonTurn: 0,
    AmmoUsedCount: 0,
    LeaveMeAlone: false,
    AmmoDamagingUsed: false,
    isTurnSkipped: false,
    StepFirstBlood: false,
  })
}

// uStats.pas:435
export function AmmoUsed(am: TAmmoType): void {
  statsState.AmmoUsedCount++
  statsState.AmmoDamagingUsed ||= vars.Ammoz[am]?.isDamaging ?? false
}

// SendStat payloads of a finished game (uStats.pas:452), rendered by the frontend stats page
export interface TeamRank {
  rank: number
  color: number
  kills: number
  team: string
}
export interface GameStats {
  result: string // siGameResult
  ranks: TeamRank[] // siTeamRank + siPlayerKills
  awards: string[] // siMaxStepDamage … siKilledHHs, as pagegamestats.cpp words them
}

const hogLabel = (hh: THedgehog): string => `${hh.Name} (${hh.Team.TeamName})`

// uStats.pas:452 best shot / best killer over all hogs (killer only if unique)
function hogAwards(awards: string[]): void {
  let msd = 0
  let msdhh: THedgehog | null = null
  let msk = 0
  let mskhh: THedgehog | null = null
  let mskcnt = 0
  for (const team of vars.TeamsArray.slice(0, vars.TeamsCount)) {
    for (const hh of team.Hedgehogs) {
      if (hh.stats.MaxStepDamageGiven > msd) {
        msdhh = hh
        msd = hh.stats.MaxStepDamageGiven
      }
      if (hh.stats.MaxStepKills === msk) mskcnt++
      else if (hh.stats.MaxStepKills > msk) {
        mskcnt = 1
        mskhh = hh
        msk = hh.stats.MaxStepKills
      }
    }
  }
  if (msdhh)
    awards.push(i18n("The best shot award was won by %1 with %2 pts.", hogLabel(msdhh), msd))
  if (mskcnt === 1 && mskhh)
    awards.push(i18n("The best killer is %1 with %2 kills in a turn.", hogLabel(mskhh), msk))
}

// uStats.pas:452 team with the strictly highest value (first one wins ties)
function maxTeam(key: keyof TTeam["stats"]): { v: number; name: string } {
  const best = { v: 0, name: "" }
  for (const t of vars.TeamsArray.slice(0, vars.TeamsCount)) {
    if (t.stats[key] > best.v) Object.assign(best, { v: t.stats[key], name: t.TeamName })
  }
  return best
}

// uStats.pas:452 team awards and hog total
function teamAwards(awards: string[]): void {
  const tk = maxTeam("TeamKills")
  const ts = maxTeam("TurnSkips")
  const td = maxTeam("TeamDamage")
  if (tk.v > 1) awards.push(i18n("%1 killed %2 of their own hedgehogs.", tk.name, tk.v))
  if (ts.v > 2) awards.push(i18n("%1 was scared and skipped turn %2 times.", ts.name, ts.v))
  if (td.v > 30)
    awards.push(
      i18n("%1 thought it's good to shoot their own hedgehogs for %2 pts.", td.name, td.v),
    )
  if (vars.KilledHHs > 0)
    awards.push(i18n("A total of %1 hedgehog(s) were killed during this round.", vars.KilledHHs))
}

const rankOf = (rank: number, t: TTeam): TeamRank => ({
  rank,
  color: t.Clan?.Color ?? 0,
  kills: t.stats.Kills,
  team: t.TeamName,
})

// uStats.pas:452 survivors rank 1, then clans in reverse death order (same turn = same rank)
function ranking(): TeamRank[] {
  const teams = vars.TeamsArray.slice(0, vars.TeamsCount)
  const ranks = teams.filter((t) => (t.Clan?.ClanHealth ?? 0) > 0).map((t) => rankOf(1, t))
  let currentRank = ranks.length > 0 ? 2 : 1
  for (const entry of statsState.ClanDeathLog) {
    let i = 0
    for (const clan of entry.KilledClans) {
      if (clan.ClanHealth !== 0 || clan.StatsHandled) continue
      for (const t of teams) if (t.Clan === clan) ranks.push(rankOf(currentRank, t))
      clan.StatsHandled = true
      i++
    }
    currentRank += i
  }
  return ranks
}

// uStats.pas:452 (graphs, siTeamStats and Lua achievements not ported)
export function SendStats(result: string): GameStats {
  const awards: string[] = []
  hogAwards(awards)
  teamAwards(awards)
  return { result, ranks: ranking(), awards }
}

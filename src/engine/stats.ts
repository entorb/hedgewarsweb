// Port of uStats.pas (game statistics; taunt voices of TurnReaction arrive with sounds in Phase 5).
import { cMaxHHIndex } from "./consts.ts"
import type { TClan, TGear, THedgehog } from "./gears/gear.ts"
import type { TAmmoType } from "./types.ts"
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

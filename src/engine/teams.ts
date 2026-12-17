// Port of uTeams.pas: teams/clans, turn switching, win check, team health.

import {
  AddAmmoStore,
  ApplyAmmoChanges,
  GetCurAmmoEntry,
  getStoreCnt,
  ResetWeapons,
  TurnStartAmmo,
} from "./ammos.ts"
import { AddCI, DeleteCI } from "./collisions.ts"
import { ParseCommand } from "./commands.ts"
import {
  aihAmmosChanged,
  cCurrHHZ,
  cHHZ,
  cMaxHHIndex,
  cMaxHogHealth,
  cMaxTeams,
  gfDisableWind,
  gfKing,
  gfOneClanMode,
  gfPerHogAmmo,
  gfPlaceHog,
  gfRandomOrder,
  gfSharedAmmo,
  gfSwitchHog,
  gfTagTeam,
  gstAttacked,
  gstAttacking,
  gstHHDriven,
  gstHHGone,
  gstInvisible,
  gstWinner,
  NoPointX,
} from "./consts.ts"
import { GetEventString, TEventId } from "./eventStrings.ts"
import { emit, type Msg, msg, PlaySound } from "./events.ts"
import { hwFloat2Float, hwMul, hwMulI, hwRound, int2hwFloat } from "./fixed.ts"
import { _0, _0_375 } from "./fixedConsts.ts"
import { TClan, type TGear, type THedgehog, TTeam } from "./gears/gear.ts"
import { AddGear, InsertGearToList, RemoveGearFromList } from "./gears/list.ts"
import { FindPlace } from "./gears/utils.ts"
import { landState } from "./land/land.ts"
import { GetRandomf, rndSign } from "./random.ts"
import { SendStats, statsState, TurnStats, TurnStatsReset } from "./stats.ts"
import { TAmmoType, TGameType, TGearType, THogEffect, TSound, TVisualGearType } from "./types.ts"
import { vars } from "./variables.ts"
import { AddVisualGear } from "./visual/visualGears.ts"

// uTeams.pas:27-36 unit globals
const fresh = () => ({
  MaxTeamHealth: 0,
  TeamsGameOver: false,
  NextClan: true,
  SwapClanPre: -1,
  SwapClanReal: -1,
  LocalTeam: -1,
  LocalAmmo: -1,
  /** web addition (net games): turn-start weapon to send as /setweap on the next tick */
  pendingWeapon: null as TAmmoType | null,
})
export const teamsState = fresh()

// uTeams.pas:1078 initModule
export function initTeams(): void {
  Object.assign(teamsState, fresh())
  vars.CurrentTeam = null
  vars.PreviousTeam = null
  vars.CurrentHedgehog = null
  vars.TeamsCount = 0
  vars.TeamsArray = []
  vars.ClansCount = 0
  vars.ClansArray = []
}

const gf = (flag: number): boolean => (landState.GameFlags & flag) !== 0
const frozen = (hh: THedgehog): number => hh.Effects[THogEffect.heFrozen]

// uTeams.pas:57
export function CheckForWin(): boolean {
  let ActiveAliveCount = 0
  let AliveClan: TClan | null = null
  for (let t = 0; t < vars.ClansCount; t++) {
    const c = vars.ClansArray[t] as TClan
    if (c.ClanHealth > 0 && !c.Passive) {
      ActiveAliveCount++
      AliveClan = c
    }
  }
  if (ActiveAliveCount > 1 || (ActiveAliveCount === 1 && gf(gfOneClanMode))) return false
  vars.TurnTimeLeft = 0
  vars.ReadyTimeLeft = 0
  if ((!vars.bBetweenTurns && vars.isInMultiShoot) || vars.bDuringWaterRise) {
    TurnStats()
    TurnStatsReset()
  }
  if (!teamsState.TeamsGameOver) {
    const result = announceResult(ActiveAliveCount === 0 ? null : AliveClan)
    AddGear(0, 0, TGearType.gtATFinishGame, 0, _0, _0, 3000)
    emit({ type: "gameStats", stats: SendStats(result) })
  }
  teamsState.TeamsGameOver = true
  vars.GameOver = true
  return true
}

// uTeams.pas:57 draw (null) or winner announcement, returns the game result text
function announceResult(clan: TClan | null): Msg {
  if (clan !== null) return announceWinner(clan)
  emit({ type: "caption", text: GetEventString(TEventId.eidRoundDraw) })
  PlaySound(TSound.sndStupid, (vars.PreviousTeam ?? vars.TeamsArray[0])?.voicepack)
  return msg("Round draw")
}

// uTeams.pas:107 win caption, winner state, camera
function announceWinner(clan: TClan): Msg {
  const teams = clan.Teams.slice(0, clan.TeamsNumber) as TTeam[]
  const single = teams.length === 1
  const allWin = !single && (teams.length === cMaxTeams || teams.length === vars.TeamsCount)
  const text = allWin
    ? msg("Everyone wins!")
    : msg("%1 wins!", teams.map((t) => t.TeamName).join(", "))
  // single team: random eidRoundWin caption (synced RNG), result text stays sidWinner
  emit({
    type: "caption",
    text: single ? GetEventString(TEventId.eidRoundWin, teams[0]?.TeamName) : text,
  })
  let winCamera = false
  for (const team of teams) {
    for (let i = 0; i <= cMaxHHIndex; i++) {
      const g = team.Hedgehogs[i]?.Gear
      if (!g) continue
      if (!winCamera) {
        vars.FollowGear = g
        winCamera = true
      }
      g.State = gstWinner
    }
  }
  PlaySound(clan.Flawless ? TSound.sndFlawless : TSound.sndVictory, teams[0]?.voicepack)
  return text
}

// uTeams.pas:192 placement phase: place the previous hog for real
function finishPlacing(): void {
  const cur = vars.CurrentHedgehog as THedgehog
  if (vars.PreviousTeam !== null && vars.PlacingHogs && cur.Unplaced) {
    cur.Unplaced = false
    if (cur.Gear !== null) {
      DeleteCI(cur.Gear)
      const g = FindPlace(cur.Gear, false, 0, landState.LAND_WIDTH, true)
      if (g !== null) AddCI(g)
    }
  } else if (vars.PreviousTeam !== null && vars.PlacingKings && cur.UnplacedKing)
    cur.UnplacedKing = false
}

const hogOk = (team: TTeam): boolean => {
  const hh = team.Hedgehogs[team.CurrHedgehog] as THedgehog
  return hh.Gear !== null && frozen(hh) < 256
}

// uTeams.pas:262 gfTagTeam variant
function nextClanIndexTagTeam(c0: number): number {
  let c = c0
  const st = statsState
  const clan = vars.ClansArray[c] as TClan
  if (clan.CurrTeam === clan.TagTeamIndex) {
    // Pascal Pred() of 0 on LongWord wraps to $FFFFFFFF before mod
    clan.TagTeamIndex = ((clan.TagTeamIndex - 1) >>> 0) % clan.TeamsNumber
    clan.CurrTeam = ((clan.CurrTeam - 1) >>> 0) % clan.TeamsNumber
    c++
    if (c === vars.ClansCount) c = 0
    if (c === teamsState.SwapClanReal) st.TotalRoundsReal++
    teamsState.NextClan = true
  }
  const nc = vars.ClansArray[c] as TClan
  if (
    !(vars.PlacingHogs || vars.PlacingKings) &&
    (nc.CurrTeam + 1) % nc.TeamsNumber === nc.TagTeamIndex &&
    c === teamsState.SwapClanPre
  ) {
    st.TotalRoundsPre++
  }
  return c
}

// uTeams.pas:262 next clan index (round counters for Sudden Death)
function nextClanIndex(c0: number): number {
  let c = c0
  const st = statsState
  if (gf(gfTagTeam)) return nextClanIndexTagTeam(c)
  c++
  if (c === vars.ClansCount) c = 0
  if (!(vars.PlacingHogs || vars.PlacingKings)) {
    if (c === teamsState.SwapClanPre) st.TotalRoundsPre++
    if (c === teamsState.SwapClanReal) st.TotalRoundsReal++
  }
  return c
}

// uTeams.pas:290 pick the next team/hog of the clan
function nextTeamInClan(clan: TClan): void {
  const PrevTeam = clan.CurrTeam
  let team: TTeam
  do {
    clan.CurrTeam = (clan.CurrTeam + 1) % clan.TeamsNumber
    team = clan.Teams[clan.CurrTeam] as TTeam
    vars.CurrentTeam = team
    if (!team.Passive) {
      const PrevHH = team.CurrHedgehog % team.HedgehogsNumber
      do team.CurrHedgehog = (team.CurrHedgehog + 1) % team.HedgehogsNumber
      while (!(hogOk(team) || team.CurrHedgehog === PrevHH))
    }
  } while (
    !(
      (!team.Passive && hogOk(team)) ||
      PrevTeam === clan.CurrTeam ||
      (clan.CurrTeam === clan.TagTeamIndex && gf(gfTagTeam))
    )
  )
}

// uTeams.pas:303 every hog of the clan frozen: thaw a bit and skip the clan
function thawClan(): void {
  const team = vars.CurrentTeam as TTeam
  const clan = team.Clan as TClan
  const cur = () => team.Hedgehogs[team.CurrHedgehog] as THedgehog
  for (let t = 0; t < clan.TeamsNumber; t++) {
    const tm = clan.Teams[t] as TTeam
    for (let i = 0; i < tm.HedgehogsNumber; i++) {
      const hh = tm.Hedgehogs[i] as THedgehog
      if (frozen(hh) > 255) hh.Effects[THogEffect.heFrozen] = Math.max(255, frozen(hh) - 50_000)
      if (hh.Gear !== null && frozen(hh) < 256 && frozen(cur()) > 255) tm.CurrHedgehog = i
    }
  }
  if (!team.Passive && (cur().Gear === null || frozen(cur()) > 255)) clan.TurnNumber++
}

// uTeams.pas:187 per-hog ammo: show the ammo store of the next living hog
function selectLocalAmmo(ct: TTeam): void {
  let c = ct.CurrHedgehog
  do c = c + 1 > cMaxHHIndex ? 0 : c + 1
  while (
    !(
      c === ct.CurrHedgehog ||
      (ct.Hedgehogs[c]?.Gear && frozen(ct.Hedgehogs[c] as THedgehog) < 50_255)
    )
  )
  teamsState.LocalAmmo = (ct.Hedgehogs[c] as THedgehog).AmmoStore
}

// uTeams.pas:187
export function SwitchHedgehog(): void {
  vars.TargetPoint.X = NoPointX
  if (vars.CurrentTeam === null) throw new Error("Team is nil!")
  finishPlacing()
  vars.PreviousTeam = vars.CurrentTeam
  const curGear = vars.CurrentHedgehog?.Gear
  if (vars.CurrentHedgehog && curGear) {
    vars.CurrentHedgehog.MultiShootAttacks = 0
    curGear.Message = 0
    curGear.Z = cHHZ
    RemoveGearFromList(curGear)
    InsertGearToList(curGear)
  }
  const ct = vars.CurrentTeam
  if (gf(gfPerHogAmmo) && !ct.ExtDriven && vars.CurrentHedgehog?.BotLevel === 0) selectLocalAmmo(ct)
  let c = (ct.Clan as TClan).ClanIndex
  let team: TTeam
  do {
    c = nextClanIndex(c)
    nextTeamInClan(vars.ClansArray[c] as TClan)
    team = vars.CurrentTeam as TTeam
    if (team.Passive || !hogOk(team)) thawClan()
  } while (!(!team.Passive && hogOk(team)))
  SwitchCurrentHedgehog(team.Hedgehogs[team.CurrHedgehog] as THedgehog)
}

// uTeams.pas:340 end of placement phases
function endPlacement(): void {
  vars.PlacingHogs = false
  vars.PlacingKings = false
  for (let t = 0; t < vars.TeamsCount; t++) {
    for (let i = 0; i <= cMaxHHIndex; i++) {
      const hh = (vars.TeamsArray[t] as TTeam).Hedgehogs[i] as THedgehog
      if (gf(gfPlaceHog) && hh.Gear !== null && hh.Unplaced) vars.PlacingHogs = true
      else if (!gf(gfPlaceHog) && gf(gfKing) && hh.Gear !== null && hh.UnplacedKing)
        vars.PlacingKings = true
    }
  }
  if (!(vars.PlacingHogs || vars.PlacingKings)) {
    for (const clan of vars.ClansArray) clan.TurnNumber = 0
    ResetWeapons()
  }
}

// uTeams.pas:356 round bookkeeping once placement is over
function initRoundCounters(): void {
  const st = statsState
  if (vars.PlacingHogs || vars.PlacingKings) return
  if (st.TotalRoundsReal === -1) st.TotalRoundsReal = 0
  if (st.TotalRoundsPre === -1 && vars.ClansCount === 1) st.TotalRoundsPre = 0
  if (teamsState.SwapClanPre === -1)
    teamsState.SwapClanPre = gf(gfRandomOrder) ? 0 : vars.ClansCount - 1
  if (teamsState.SwapClanReal === -1)
    teamsState.SwapClanReal = ((vars.CurrentTeam as TTeam).Clan as TClan).ClanIndex
}

// uTeams.pas:425 turn time for the new hog
function startTurnTime(cur: THedgehog): void {
  if (vars.PlacingHogs) {
    vars.TurnTimeLeft = cur.Unplaced ? 15_000 : 0
    return
  }
  if (vars.PlacingKings) {
    vars.TurnTimeLeft = cur.King && cur.UnplacedKing ? vars.cHedgehogTurnTime : 0
    return
  }
  if (gf(gfTagTeam) && !teamsState.NextClan) {
    if (vars.TagTurnTimeLeft !== 0) vars.TurnTimeLeft = vars.TagTurnTimeLeft
    vars.TagTurnTimeLeft = 0
  } else {
    vars.TurnTimeLeft = vars.cHedgehogTurnTime
    vars.TagTurnTimeLeft = 0
    teamsState.NextClan = false
  }
  startSwitcherOrFinger(cur)
}

// uTeams.pas:455 switch-hog round starts a switcher, else the finger points at the hog
function startSwitcherOrFinger(cur: THedgehog): void {
  const kingPlacingRound = gf(gfKing) && !gf(gfPlaceHog) && statsState.TotalRoundsReal === -1
  if (gf(gfSwitchHog) && !(vars.CurrentTeam as TTeam).hasGone && !kingPlacingRound) {
    const g = cur.Gear as TGear
    const sw = AddGear(hwRound(g.X), hwRound(g.Y), TGearType.gtSwitcher, 0, _0, _0, 0)
    vars.CurAmmoGear = sw
    vars.lastGearByUID = sw
  } else {
    vars.bShowFinger = true
  }
}

// uTeams.pas:331 frozen hogs of the clan thaw a bit each turn
function thawClanHogs(clan: TClan): void {
  for (const tm of clan.Teams.slice(0, clan.TeamsNumber) as TTeam[]) {
    for (const hh of tm.Hedgehogs.slice(0, tm.HedgehogsNumber)) {
      if (frozen(hh) > 255) hh.Effects[THogEffect.heFrozen] = Math.max(255, frozen(hh) - 50_000)
    }
  }
}

// uTeams.pas:331 random wind for the new turn
function newWind(): void {
  vars.cWindSpeed = rndSign(hwMul(hwMulI(GetRandomf(), 2), vars.cMaxWindSpeed))
  vars.cWindSpeedf = hwFloat2Float(vars.cWindSpeed)
}

// uTeams.pas:331 make the hog gear the driven, followed one
function activateHogGear(cur: THedgehog): void {
  const g = cur.Gear as TGear
  if (cur.BotLevel !== 0) g.AIHints &= ~aihAmmosChanged
  g.Z = cCurrHHZ
  g.State = gstHHDriven
  g.Active = true
  g.Power = 0
  g.LastDamage = null
  RemoveGearFromList(g)
  InsertGearToList(g)
  vars.FollowGear = g
}

// uTeams.pas:331
export function AfterSwitchHedgehog(): void {
  if (vars.PlacingHogs || vars.PlacingKings) endPlacement()
  initRoundCounters()
  const team = vars.CurrentTeam as TTeam
  const clan = team.Clan as TClan
  clan.TurnNumber++
  thawClanHogs(clan)
  const cur = vars.CurrentHedgehog as THedgehog
  if (GetCurAmmoEntry(cur).Count === 0) cur.CurAmmoType = TAmmoType.amNothing
  activateHogGear(cur)
  if (!gf(gfDisableWind)) newWind()
  autoSelectWeapon(cur)
  ApplyAmmoChanges(cur)
  startTurnTime(cur)
  vars.IsGetAwayTime = false
  announceReady(cur, team)
}

// web addition: a human hog starts with a usable weapon (original: amNothing on turn 1 and after the
// last one is used up). Demos replay Pascal inputs (amNothing). Net games: own human teams send it as
// /setweap at the start of the next tick (sent now, a peer would apply it before its own turn switch).
function autoSelectWeapon(cur: THedgehog): void {
  if (cur.BotLevel !== 0 || vars.PlacingHogs || vars.PlacingKings) return
  if (vars.GameType === TGameType.gmtLocal) cur.CurAmmoType = TurnStartAmmo(cur)
  else if (vars.GameType === TGameType.gmtNet && !cur.Team.ExtDriven) {
    const a = TurnStartAmmo(cur)
    if (a !== cur.CurAmmoType) teamsState.pendingWeapon = a
  }
}

// see autoSelectWeapon (net games)
export function issueTurnStartWeapon(): void {
  const a = teamsState.pendingWeapon
  if (a === null) return
  teamsState.pendingWeapon = null
  if (!vars.CurrentTeam?.ExtDriven)
    ParseCommand(`setweap ${a === 0 ? "~" : String.fromCodePoint(a)}`)
}

// uTeams.pas:331 turn start announcement and ready delay
function announceReady(cur: THedgehog, team: TTeam): void {
  if (vars.TurnTimeLeft > 0 && cur.BotLevel === 0) {
    PlaySound(team.ExtDriven ? TSound.sndHmm : TSound.sndYesSir, team.voicepack)
    if (vars.cHedgehogTurnTime < 1_000_000) vars.ReadyTimeLeft = vars.cReadyDelay
    emit({ type: "caption", text: msg("Get ready %1!", team.TeamName) })
  } else {
    if (vars.TurnTimeLeft > 0) PlaySound(TSound.sndHmm, team.voicepack)
    vars.ReadyTimeLeft = 0
  }
}

// uTeams.pas:504
export function AddTeam(TeamColor: number): TTeam {
  if (vars.TeamsCount >= cMaxTeams) throw new Error("Too many teams")
  const team = new TTeam()
  team.AttackBar = 2
  vars.TeamsArray[vars.TeamsCount] = team
  vars.TeamsCount++
  let c = vars.ClansCount - 1
  while (c >= 0 && (vars.ClansArray[c] as TClan).Color !== TeamColor) c--
  let clan: TClan
  if (c < 0) {
    clan = new TClan()
    vars.ClansArray[vars.ClansCount] = clan
    vars.ClansCount++
    clan.ClanIndex = vars.ClansCount - 1
    clan.Color = TeamColor
    clan.Flawless = true
  } else clan = vars.ClansArray[c] as TClan
  team.Clan = clan
  clan.Teams[clan.TeamsNumber] = team
  clan.Passive = false
  clan.TeamsNumber++
  vars.SpawnClansArray = vars.ClansArray
  vars.CurrentTeam = team
  return team
}

// uTeams.pas:561
export function RecountAllTeamsHealth(): void {
  for (let t = 0; t < vars.TeamsCount; t++) RecountTeamHealth(vars.TeamsArray[t] as TTeam)
}

// uTeams.pas:568 (shortcut: MissionTeam is never set without Lua missions)
export function InitTeams(): void {
  for (let t = 0; t < vars.TeamsCount; t++) {
    const team = vars.TeamsArray[t] as TTeam
    const h0 = team.Hedgehogs[0] as THedgehog
    if (!team.ExtDriven && h0.BotLevel === 0) {
      ;(team.Clan as TClan).LocalOrAlly = true
      teamsState.LocalTeam = t
      teamsState.LocalAmmo = h0.AmmoStore
    }
    let th = 0
    for (const hh of team.Hedgehogs) if (hh.Gear) th += hh.Gear.Health
    if (th > teamsState.MaxTeamHealth) teamsState.MaxTeamHealth = th
    if (gf(gfKing)) initKing(team, h0, th)
  }
  RecountAllTeamsHealth()
}

// uTeams.pas:590 king buffs
function initKing(team: TTeam, h0: THedgehog, th0: number): void {
  let th = th0
  const g = h0.Gear as TGear
  team.hasKing = true
  h0.King = true
  h0.Hat = "crown"
  h0.Effects[THogEffect.hePoisoned] = 0
  const h = g.Health
  g.Health = hwRound(hwMul(int2hwFloat(th), _0_375))
  if (g.Health > h) {
    th = th - h + g.Health
    if (th > teamsState.MaxTeamHealth) teamsState.MaxTeamHealth = th
  } else g.Health = h
  if (g.Health < 0 || g.Health > cMaxHogHealth) g.Health = cMaxHogHealth
  h0.InitialHealth = g.Health
}

// uTeams.pas:617
export function TeamSize(p: TTeam): number {
  return p.Hedgehogs.filter((h) => h.Gear !== null).length
}

// uTeams.pas:627
function RecountClanHealth(clan: TClan): void {
  clan.ClanHealth = 0
  for (let i = 0; i < clan.TeamsNumber; i++) clan.ClanHealth += (clan.Teams[i] as TTeam).TeamHealth
}

// uTeams.pas:638
export function RecountTeamHealth(team: TTeam): void {
  team.TeamHealth = 0
  for (const hh of team.Hedgehogs) {
    if (hh.Gear !== null) team.TeamHealth += hh.Gear.Health
    else if (hh.GearHidden !== null) team.TeamHealth += hh.GearHidden.Health
  }
  if (team.TeamHealth > teamsState.MaxTeamHealth) {
    teamsState.MaxTeamHealth = team.TeamHealth
    RecountAllTeamsHealth()
  }
  RecountClanHealth(team.Clan as TClan)
}

// uTeams.pas:681 (shortcut: hasGone teams arrive with net play, v3)
export function TeamGoneEffect(Team: TTeam): void {
  if (Team.skippedTurns < 3) {
    Team.skippedTurns++
    for (const hh of Team.Hedgehogs) if (hh.Gear) hh.Gear.State &= ~gstHHDriven
    ParseCommand("/skip")
    return
  }
  for (const hh of Team.Hedgehogs) {
    if (hh.GearHidden !== null) RestoreHog(hh)
    if (hh.Gear) {
      hh.Effects[THogEffect.heInvulnerable] = 0
      hh.Gear.Damage = hh.Gear.Health
      hh.Gear.State = (hh.Gear.State | gstHHGone) & ~gstHHDriven
    }
  }
}

// uTeams.pas:662 hog back from the tardis
export function RestoreHog(HH: THedgehog): void {
  const g = HH.GearHidden as TGear
  HH.Gear = g
  HH.GearHidden = null
  InsertGearToList(g)
  g.State = (g.State & ~(gstHHDriven | gstInvisible | gstAttacking)) | gstAttacked
  AddCI(g)
  g.Active = true
  AddVisualGear(0, 0, TVisualGearType.vgtTeamHealthSorter)
}

// uTeams.pas:736 "addhh <botlevel> <health> <name>"
export function AddHH(BotLevel: number, Health: number, Name: string): THedgehog {
  const team = vars.CurrentTeam
  if (team === null) throw new Error("Can't add hedgehogs yet, add a team first!")
  if (team.HedgehogsNumber > cMaxHHIndex)
    throw new Error(`Can't add hedgehog to "${team.TeamName}"!`)
  if (Health <= 0 || Health > cMaxHogHealth) throw new Error("Invalid hedgehog health")
  const hh = team.Hedgehogs[team.HedgehogsNumber] as THedgehog
  SwitchCurrentHedgehog(hh)
  hh.BotLevel = BotLevel
  hh.Team = team
  const g = AddGear(0, 0, TGearType.gtHedgehog, 0, _0, _0, 0)
  g.Health = Health
  if (gf(gfSharedAmmo)) hh.AmmoStore = (team.Clan as TClan).ClanIndex
  else if (gf(gfPerHogAmmo)) {
    AddAmmoStore()
    hh.AmmoStore = getStoreCnt() - 1
  } else {
    hh.AmmoStore = vars.TeamsCount - 1
  }
  hh.Gear = g
  hh.Name = Name
  hh.InitialHealth = Health
  hh.RevengeHog = null
  hh.FlownOffMap = false
  team.CurrHedgehog = team.HedgehogsNumber
  team.HedgehogsNumber++
  return hh
}

// uTeams.pas:1005
export function SwitchCurrentHedgehog(newHog: THedgehog): void {
  const old = vars.CurrentHedgehog
  const oldCI = old?.Gear != null && old.Gear.CollisionIndex >= 0
  const newCI = newHog.Gear !== null && newHog.Gear.CollisionIndex >= 0
  if (oldCI) DeleteCI(old?.Gear as TGear)
  if (newCI) DeleteCI(newHog.Gear as TGear)
  vars.CurrentHedgehog = newHog
  if (oldCI) AddCI(old?.Gear as TGear)
  if (newCI) AddCI(newHog.Gear as TGear)
}

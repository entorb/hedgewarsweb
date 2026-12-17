// Headless game driver: engine config lines (Qt frontend IPC format, see data/gameConfig.ts) →
// game start (hwengine.pas DoTimer gsStart) → 1 ms ticks (uGame.pas DoGameTick).
import { initAI, ProcessBot } from "./ai/ai.ts"
import { initAIMisc } from "./ai/misc.ts"
import { AssignStores, DisableSomeWeapons, initAmmos } from "./ammos.ts"
import { initCollisions } from "./collisions.ts"
import { endDeveloperMode, initCommands, ParseCommand } from "./commands.ts"
import { cMaxHHIndex } from "./consts.ts"
import type { TTeam } from "./gears/gear.ts"
import { resetHedgehogState } from "./gears/hedgehog.ts"
import { resetGCounter } from "./gears/list.ts"
import { AddMiscGears, AssignHHCoords, initGears, ProcessGears } from "./gears/process.ts"
import { FlushMessages, initIPC, ipcState, NetGetNextCmd } from "./ipc.ts"
import { landState } from "./land/land.ts"
import { GetRandom, SetRandomSeed } from "./random.ts"
import { initStats } from "./stats.ts"
import {
  InitTeams,
  initTeams,
  issueTurnStartWeapon,
  RecountAllTeamsHealth,
  teamsState,
} from "./teams.ts"
import { TGameState, TGameType } from "./types.ts"
import { initVariables, vars } from "./variables.ts"
import { addBackgroundVisuals } from "./visual/particles.ts"
import { initVisualGears } from "./visual/visualGears.ts"

// all engine unit initModule calls (hwengine.pas initEverything), keeps the land as generated
export function initEngine(): void {
  const gameFlags = landState.GameFlags
  initVariables()
  initCollisions()
  initAmmos()
  initStats()
  initTeams()
  initGears()
  initVisualGears()
  initCommands()
  initAI()
  initAIMisc()
  initIPC()
  resetGCounter()
  resetHedgehogState()
  landState.GameFlags = gameFlags
}

// uIO.pas ParseIPCCommand subset: "T<type>" game type, "e<cmd>" engine command
export function applyConfig(lines: readonly string[]): void {
  for (const line of lines) {
    if (line.startsWith("TL")) vars.GameType = TGameType.gmtLocal
    else if (line.startsWith("TN")) vars.GameType = TGameType.gmtNet
    else if (line.startsWith("TD")) vars.GameType = TGameType.gmtDemo
    else if (line.startsWith("e")) ParseCommand(line.slice(1))
  }
  InitTeams()
  AssignStores()
  endDeveloperMode()
}

// uGears.pas:1114
function RandomizeHHAnim(): void {
  for (const clan of vars.SpawnClansArray.slice(0, vars.ClansCount)) {
    for (const team of clan.Teams.slice(0, clan.TeamsNumber) as TTeam[]) {
      for (let i = 0; i <= cMaxHHIndex; i++) {
        const g = team.Hedgehogs[i]?.Gear
        if (g) g.Pos = GetRandom(19)
      }
    }
  }
}

// hwengine.pas:86 gsStart, after GenMap filled landState
export function startGame(): void {
  if (landState.hasBorder) DisableSomeWeapons()
  SetRandomSeed(vars.cSeed, false)
  AssignHHCoords()
  AddMiscGears()
  addBackgroundVisuals()
  RandomizeHHAnim()
  for (let t = 0; t < vars.TeamsCount; t++)
    teamsState.MaxTeamHealth = (vars.TeamsArray[t] as TTeam).TeamHealth
  RecountAllTeamsHealth()
  vars.GameState = TGameState.gsGame
}

// uGame.pas:117 one engine tick (remote ExtDriven teams: use netTick)
export function tick(): void {
  if (vars.GameState !== TGameState.gsGame) return
  issueTurnStartWeapon()
  if (vars.CurrentHedgehog?.BotLevel && !vars.CurrentTeam?.ExtDriven) ProcessBot()
  ProcessGears()
}

// uGame.pas:76 per-frame part before the tick loop: on a local turn read untimed remote messages
// (team gone/back) and send the keepalive. lag = real ms since the last frame.
export function netFrame(lag: number): void {
  if (vars.CurrentTeam?.ExtDriven) return
  NetGetNextCmd()
  ipcState.isInLag = false
  FlushMessages(lag)
}

// uGame.pas:117 loop body: remote turn → run its due commands first. false = isInLag (no remote input
// for this tick yet): stop ticking this frame and retry after more messages arrived (gmtNet break).
export function netTick(): boolean {
  if (vars.GameState !== TGameState.gsGame) return false
  if (vars.CurrentTeam?.ExtDriven) {
    NetGetNextCmd()
    if (ipcState.isInLag) return false
  }
  tick()
  return true
}

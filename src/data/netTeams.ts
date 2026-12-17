// Net room teams, proto 59 (QTfrontend net/newnetclient.cpp AddTeam / ADD_TEAM, team.cpp
// HWTeam(QStringList)): our Team ↔ the wire, and the full game setup at RUN_GAME.

import type { GameSetup, PlayingTeam } from "./gameConfig.ts"
import type { NetSetup } from "./netConfig.ts"
import { HEDGEHOGS_PER_TEAM, type Team } from "./teams.ts"

/** HWTeam m_numHedgehogs default until the server's HH_NUM arrives */
const DEFAULT_HOGS = 4
/** ADD_TEAM from the server without the command: name grave fort voice flag owner difficulty + 8 × (name hat) */
const ADD_TEAM_FIELDS = 7 + 2 * HEDGEHOGS_PER_TEAM

/** our ADD_TEAM request, a net/protocol.ts TeamInfo (the server sets owner, color and hog count) */
export function teamInfo(team: Team, color: number) {
  return {
    owner: "",
    name: team.name,
    color,
    grave: team.grave,
    fort: team.fort,
    voicePack: team.voice,
    flag: team.flag,
    difficulty: team.difficulty,
    hedgehogs: team.hogs.slice(0, HEDGEHOGS_PER_TEAM).map((h) => ({ name: h.name, hat: h.hat })),
  }
}

/** the server's ADD_TEAM fields (another client's team), null when malformed */
export function parseTeamAdd(fields: string[]): PlayingTeam | null {
  if (fields.length !== ADD_TEAM_FIELDS) {
    return null
  }
  const [name, grave, fort, voice, flag, owner, difficulty] = fields as [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ]
  const hogs = Array.from({ length: HEDGEHOGS_PER_TEAM }, (_, i) => ({
    name: fields[7 + 2 * i] as string,
    hat: fields[8 + 2 * i] || "NoHat", // team.cpp: an empty hat once slipped through
  }))
  const team: Team = { name, grave, fort, voice, flag, difficulty: Number(difficulty) || 0, hogs }
  return { team, owner, color: 0, hogCount: DEFAULT_HOGS }
}

/** own team accepted by the server (TEAM_ACCEPTED): owned by us, color/hogs follow from the server */
export const acceptedTeam = (team: Team, me: string): PlayingTeam => ({
  team,
  owner: me,
  color: 0,
  hogCount: DEFAULT_HOGS,
})

/** RUN_GAME: room config + teams in server order; teams of other clients are network driven */
export function netGameSetup(setup: NetSetup, teams: PlayingTeam[], me: string): GameSetup {
  return {
    ...setup,
    teams: teams.map((t) => ({ ...t, remote: t.owner !== me })),
  }
}

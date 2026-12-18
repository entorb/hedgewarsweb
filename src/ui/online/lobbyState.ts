// DOM-free lobby/room model fed by server messages (QTfrontend HWNewNet::ParseCmd, roomslistmodel).

import type { PlayingTeam } from "../../data/gameConfig.ts"
import { applyCfg } from "../../data/netConfig.ts"
import { acceptedTeam, parseTeamAdd } from "../../data/netTeams.ts"
import type { Team } from "../../data/teams.ts"
import { parseRooms, type RoomInfo, type ServerMessage } from "../../net/protocol.ts"

export const CHAT_MAX = 200

export interface ChatLine {
  /** empty = system text */
  nick: string
  text: string
}

export interface RoomView {
  name: string
  members: string[]
}

export interface LobbyState {
  me: string
  rooms: RoomInfo[]
  players: string[]
  lobbyChat: ChatLine[]
  roomChat: ChatLine[]
  room: RoomView | null
  /** CLIENT_FLAGS letters per nick ('h' room master, 'r' ready; 'u', 'i', 'a', 'c' lobby-wide) */
  flags: Map<string, Set<string>>
  /** room game config, CFG name → values (data/netConfig.ts reads it) */
  config: Map<string, string[]>
  /** room teams in server order (TEAM_ACCEPTED/ADD_TEAM), owner = nick */
  teams: PlayingTeam[]
  /** own teams sent with ADD_TEAM, waiting for TEAM_ACCEPTED */
  pendingTeams: Team[]
  /** room name of the last CREATE_ROOM/JOIN_ROOM request, used when the own JOINED arrives */
  pendingRoom: string
  /** server greetings already shown: kept across reconnects, apart from the capped chat log */
  greetings: Set<string>
}

export function createLobby(me: string): LobbyState {
  return {
    me,
    rooms: [],
    players: [],
    lobbyChat: [],
    roomChat: [],
    room: null,
    flags: new Map(),
    config: new Map(),
    teams: [],
    pendingTeams: [],
    pendingRoom: "",
    greetings: new Set(),
  }
}

export function pushChat(log: ChatLine[], line: ChatLine): void {
  log.push(line)
  if (log.length > CHAT_MAX) {
    log.splice(0, log.length - CHAT_MAX)
  }
}

const without = (list: string[], nick: string): string[] => list.filter((n) => n !== nick)

function addUnique(list: string[], nicks: string[]): string[] {
  return [...list, ...nicks.filter((n) => !list.includes(n))]
}

export function leaveRoomState(s: LobbyState): void {
  s.room = null
  s.roomChat = []
  // lobby-wide flags come only with LOBBY_JOINED; a room join resends 'h' and 'r'
  for (const f of s.flags.values()) {
    f.delete("h")
    f.delete("r")
  }
  s.config.clear()
  s.teams = []
  s.pendingTeams = []
}

const findTeam = (s: LobbyState, name: string): PlayingTeam | undefined =>
  s.teams.find((t) => t.team.name === name)

/** own ADD_TEAM sent */
export function requestTeam(s: LobbyState, team: Team): void {
  s.pendingTeams = [...s.pendingTeams.filter((t) => t.name !== team.name), team]
}

/** REMOVE_TEAM received, or own REMOVE_TEAM sent (no reply to self, as Qt removes it locally) */
export function dropTeam(s: LobbyState, name: string): void {
  s.teams = s.teams.filter((t) => t.team.name !== name)
  s.pendingTeams = s.pendingTeams.filter((t) => t.name !== name)
}

/** TEAM_COLOR received or sent by the master (the server does not echo to the sender) */
export function setTeamColor(s: LobbyState, name: string, color: number): void {
  const t = findTeam(s, name)
  if (t) {
    t.color = color
  }
}

/** HH_NUM received or sent by the master */
export function setTeamHogs(s: LobbyState, name: string, hogCount: number): void {
  const t = findTeam(s, name)
  if (t) {
    t.hogCount = hogCount
  }
}

function teamAccepted(s: LobbyState, name: string): void {
  const team = s.pendingTeams.find((t) => t.name === name)
  s.pendingTeams = s.pendingTeams.filter((t) => t !== team)
  if (team && !findTeam(s, name)) {
    s.teams.push(acceptedTeam(team, s.me))
  }
}

function teamAdded(s: LobbyState, fields: string[]): void {
  const t = parseTeamAdd(fields)
  if (t && !findTeam(s, t.team.name)) {
    s.teams.push(t)
  }
}

function system(s: LobbyState, text: string): void {
  pushChat(s.room ? s.roomChat : s.lobbyChat, { nick: "", text })
}

function applyFlags(s: LobbyState, flags: string, nicks: string[]): void {
  const set = flags.startsWith("+")
  for (const nick of nicks) {
    const cur = s.flags.get(nick) ?? new Set<string>()
    for (const c of flags.slice(1)) {
      if (set) {
        cur.add(c)
      } else {
        cur.delete(c)
      }
    }
    s.flags.set(nick, cur)
  }
}

function roomJoined(s: LobbyState, nicks: string[]): void {
  if (s.room) {
    s.room.members = addUnique(s.room.members, nicks)
  } else if (nicks.includes(s.me)) {
    s.room = { name: s.pendingRoom, members: [...nicks] }
    s.roomChat = []
  }
}

function roomUpdated(s: LobbyState, old: string, fields: string[]): void {
  const [room] = parseRooms(fields)
  if (!room) {
    return
  }
  s.rooms = s.rooms.map((r) => (r.name === old ? room : r))
  if (s.room?.name === old) {
    s.room.name = room.name
  }
}

type Reducer<K extends ServerMessage["type"]> = (
  s: LobbyState,
  a: Extract<ServerMessage, { type: K }>["args"],
) => void

type Table = { [K in ServerMessage["type"]]?: Reducer<K> }

const REDUCERS: Table = {
  Connected: (s) => {
    s.rooms = []
    s.players = []
    leaveRoomState(s)
    s.flags.clear()
  },
  LobbyJoined: (s, [nicks]) => {
    s.players = addUnique(s.players, nicks)
  },
  LobbyLeft: (s, [nick]) => {
    s.players = without(s.players, nick)
  },
  Rooms: (s, [fields]) => {
    s.rooms = parseRooms(fields)
  },
  RoomAdd: (s, [fields]) => {
    s.rooms.push(...parseRooms(fields))
  },
  RoomUpdated: (s, [old, fields]) => roomUpdated(s, old, fields),
  RoomRemove: (s, [name]) => {
    s.rooms = s.rooms.filter((r) => r.name !== name)
  },
  ChatMsg: (s, [nick, text]) => pushChat(s.room ? s.roomChat : s.lobbyChat, { nick, text }),
  ClientFlags: (s, [flags, nicks]) => applyFlags(s, flags, nicks),
  RoomJoined: (s, [nicks]) => roomJoined(s, nicks),
  RoomLeft: (s, [nick]) => {
    if (s.room) {
      s.room.members = without(s.room.members, nick)
    }
  },
  ConfigEntry: (s, [name, values]) => applyCfg(s.config, name, values),
  TeamAdd: (s, [fields]) => teamAdded(s, fields),
  TeamAccepted: (s, [name]) => teamAccepted(s, name),
  TeamRemove: (s, [name]) => dropTeam(s, name),
  TeamColor: (s, [name, color]) => setTeamColor(s, name, color),
  HedgehogsNumber: (s, [name, n]) => setTeamHogs(s, name, n),
  Kicked: leaveRoomState,
  RoomAbandoned: leaveRoomState,
  // numeric NOTICEs are codes (0 = nick taken), handled by the client
  Notice: (s, [text]) => {
    if (!/^\d+$/u.test(text)) {
      system(s, text)
    }
  },
  Warning: (s, [text]) => system(s, text),
  Error: (s, [text]) => system(s, text),
  // the login greeting comes again after each reconnect: show it once
  ServerMessage: (s, [text]) => {
    if (!s.greetings.has(text)) {
      s.greetings.add(text)
      pushChat(s.lobbyChat, { nick: "", text })
    }
  },
}

/** applies one server message in place */
export function reduce(s: LobbyState, m: ServerMessage): void {
  ;(REDUCERS[m.type] as ((s: LobbyState, a: unknown) => void) | undefined)?.(s, m.args)
}

export const isMaster = (s: LobbyState, nick: string): boolean =>
  s.flags.get(nick)?.has("h") === true
export const isReady = (s: LobbyState, nick: string): boolean =>
  s.flags.get(nick)?.has("r") === true
/** HWNewNet::allPlayersReady: every room member has the ready flag */
export const allReady = (s: LobbyState): boolean =>
  (s.room?.members ?? []).every((n) => isReady(s, n))
export const roomInGame = (r: RoomInfo): boolean => r.flags.includes("g")
export const roomLocked = (r: RoomInfo): boolean => r.flags.includes("p")

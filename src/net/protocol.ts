// Hedgewars lobby protocol (proto 59): client message serialization, server
// message parsing, stream framing. Ground truth: server/hedgewars-network-protocol
// (messages.rs, parser.rs); __tests__/protocol-golden.json is exported from it.
// Port of HedgewarsWeb (github.com/TheChosenOne1984/HedgewarsWeb)
// web/src/lib/protocol/messages.ts, GPLv2.
//
// A message is a list of lines terminated by an empty line: "A\nB\n\n".
// Config payloads (CFG SCHEME/AMMO/…) stay opaque string lists here.

export const PROTOCOL_VERSION = 59

/** fields per room in ROOMS / ROOM ADD / ROOM UPD for proto 59 (60 appends the room's protocol) */
export const ROOM_INFO_FIELDS = 9

type ServerVar =
  | { type: "MOTDNew"; args: [string] }
  | { type: "MOTDOld"; args: [string] }
  | { type: "LatestProto"; args: [number] }

type VoteType =
  | { type: "Kick"; args: [string] }
  | { type: "Map"; args: [string | null] }
  | { type: "Pause"; args: [] }
  | { type: "NewSeed"; args: [] }
  | { type: "HedgehogsPerTeam"; args: [number] }

export type GameCfg =
  | { type: "FeatureSize"; args: [number] }
  | { type: "MapType"; args: [string] }
  | { type: "MapGenerator"; args: [number] }
  | { type: "MazeSize"; args: [number] }
  | { type: "Seed"; args: [string] }
  | { type: "Template"; args: [number] }
  | { type: "Ammo"; args: [string, string | null] }
  | { type: "Scheme"; args: [string, string[]] }
  | { type: "Script"; args: [string] }
  | { type: "Theme"; args: [string] }
  | { type: "DrawnMap"; args: [string] }

interface HedgehogInfo {
  name: string
  hat: string
}

export interface TeamInfo {
  owner: string
  name: string
  color: number
  grave: string
  fort: string
  voicePack: string
  flag: string
  difficulty: number
  /** always 8 entries (MAX_HEDGEHOGS_PER_TEAM) */
  hedgehogs: HedgehogInfo[]
}

export type ClientMessage =
  | { type: "Ping"; args: [] }
  | { type: "Pong"; args: [] }
  | { type: "Quit"; args: [string | null] }
  | { type: "Global"; args: [string] }
  | { type: "Watch"; args: [number] }
  | { type: "ToggleServerRegisteredOnly"; args: [] }
  | { type: "SuperPower"; args: [] }
  | { type: "Info"; args: [string] }
  | { type: "Help"; args: [] }
  | { type: "Nick"; args: [string, string | null] }
  | { type: "Proto"; args: [number] }
  | { type: "Password"; args: [string, string] }
  | { type: "LegacyPassword"; args: [string] }
  | { type: "Checker"; args: [number, string, string] }
  | { type: "List"; args: [] }
  | { type: "Chat"; args: [string] }
  | { type: "CreateRoom"; args: [string, string | null] }
  | { type: "JoinRoom"; args: [string, string | null] }
  | { type: "Follow"; args: [string] }
  | { type: "Rnd"; args: [string[]] }
  | { type: "Kick"; args: [string] }
  | { type: "Ban"; args: [string, string, number] }
  | { type: "BanIp"; args: [string, string, number] }
  | { type: "BanNick"; args: [string, string, number] }
  | { type: "RoomBan"; args: [string] }
  | { type: "BanList"; args: [] }
  | { type: "Unban"; args: [string] }
  | { type: "SetServerVar"; args: [ServerVar] }
  | { type: "GetServerVar"; args: [] }
  | { type: "ClearAccountsCache"; args: [] }
  | { type: "RestartServer"; args: [] }
  | { type: "RestartServerConfirm"; args: [] }
  | { type: "Stats"; args: [] }
  | { type: "Part"; args: [string | null] }
  | { type: "Cfg"; args: [GameCfg] }
  | { type: "AddTeam"; args: [TeamInfo] }
  | { type: "RemoveTeam"; args: [string] }
  | { type: "SetHedgehogsNumber"; args: [string, number] }
  | { type: "SetTeamColor"; args: [string, number] }
  | { type: "ToggleReady"; args: [] }
  | { type: "StartGame"; args: [] }
  | { type: "EngineMessage"; args: [string] }
  | { type: "RoundFinished"; args: [] }
  | { type: "ToggleRestrictJoin"; args: [] }
  | { type: "ToggleRestrictTeams"; args: [] }
  | { type: "ToggleRegisteredOnly"; args: [] }
  | { type: "RoomName"; args: [string] }
  | { type: "Delegate"; args: [string] }
  | { type: "TeamChat"; args: [string] }
  | { type: "MaxTeams"; args: [number] }
  | { type: "Fix"; args: [] }
  | { type: "Unfix"; args: [] }
  | { type: "Greeting"; args: [string | null] }
  | { type: "CallVote"; args: [VoteType | null] }
  | { type: "Vote"; args: [boolean] }
  | { type: "ForceVote"; args: [boolean] }
  | { type: "Save"; args: [string, string] }
  | { type: "Delete"; args: [string] }
  | { type: "SaveRoom"; args: [string] }
  | { type: "LoadRoom"; args: [string] }
  | { type: "CheckerReady"; args: [] }
  | { type: "CheckedOk"; args: [string[]] }
  | { type: "CheckedFail"; args: [string] }

export type ServerMessage =
  | { type: "Connected"; args: [string, number] }
  | { type: "Redirect"; args: [number] }
  | { type: "Ping"; args: [] }
  | { type: "Pong"; args: [] }
  | { type: "Bye"; args: [string] }
  | { type: "Nick"; args: [string] }
  | { type: "Token"; args: [string] }
  | { type: "Proto"; args: [number] }
  | { type: "AskPassword"; args: [string] }
  | { type: "ServerAuth"; args: [string] }
  | { type: "AdminAccess"; args: [] }
  | { type: "LogonPassed"; args: [] }
  | { type: "LobbyLeft"; args: [string, string] }
  | { type: "LobbyJoined"; args: [string[]] }
  | { type: "ChatMsg"; args: [string, string] }
  | { type: "ClientFlags"; args: [string, string[]] }
  | { type: "Rooms"; args: [string[]] }
  | { type: "RoomAdd"; args: [string[]] }
  | { type: "RoomJoined"; args: [string[]] }
  | { type: "RoomLeft"; args: [string, string] }
  | { type: "RoomRemove"; args: [string] }
  | { type: "RoomAbandoned"; args: [string] }
  | { type: "RoomUpdated"; args: [string, string[]] }
  | { type: "RoomControlAccess"; args: [boolean] }
  | { type: "Joining"; args: [string] }
  | { type: "TeamAdd"; args: [string[]] }
  | { type: "TeamRemove"; args: [string] }
  | { type: "TeamAccepted"; args: [string] }
  | { type: "TeamColor"; args: [string, number] }
  | { type: "HedgehogsNumber"; args: [string, number] }
  | { type: "ConfigEntry"; args: [string, string[]] }
  | { type: "Kicked"; args: [] }
  | { type: "RunGame"; args: [] }
  | { type: "ForwardEngineMessage"; args: [string[]] }
  | { type: "RoundFinished"; args: [] }
  | { type: "ReplayStart"; args: [] }
  | { type: "Info"; args: [string[]] }
  | { type: "ServerMessage"; args: [string] }
  | { type: "ServerVars"; args: [string[]] }
  | { type: "BanList"; args: [string[]] }
  | { type: "Notice"; args: [string] }
  | { type: "Warning"; args: [string] }
  | { type: "Error"; args: [string] }
  | { type: "Replay"; args: [string[]] }
  | { type: "LegacyReady"; args: [boolean, string[]] }

// ---- serialization ----

type ArgsOf<U extends { type: string; args: unknown[] }, K extends U["type"]> = Extract<
  U,
  { type: K }
>["args"]
type Table<U extends { type: string; args: unknown[] }> = {
  [K in U["type"]]: (...a: ArgsOf<U, K>) => (string | number)[]
}

const opt = (s: string | null): string[] => (s === null ? [] : [s])
const cmd = (text: string): string[] => ["CMD", text]
const yesNo = (b: boolean): string => (b ? "YES" : "NO")

const SERVER_VAR: Table<ServerVar> = {
  MOTDNew: (s) => ["MOTD_NEW", s],
  MOTDOld: (s) => ["MOTD_OLD", s],
  LatestProto: (n) => ["LATEST_PROTO", n],
}

const VOTE: Table<VoteType> = {
  Kick: (nick) => ["KICK", nick],
  Map: (name) => ["MAP", ...opt(name)],
  Pause: () => ["PAUSE"],
  NewSeed: () => ["NEWSEED"],
  HedgehogsPerTeam: (n) => ["HEDGEHOGS", n],
}

/** GameCfg as name followed by its values, as sent with CFG */
const GAME_CFG: Table<GameCfg> = {
  FeatureSize: (n) => ["FEATURE_SIZE", n],
  MapType: (s) => ["MAP", s],
  MapGenerator: (n) => ["MAPGEN", n],
  MazeSize: (n) => ["MAZE_SIZE", n],
  Seed: (s) => ["SEED", s],
  Template: (n) => ["TEMPLATE", n],
  Ammo: (name, ammo) => ["AMMO", name, ...opt(ammo)],
  Scheme: (name, values) => ["SCHEME", name, ...values],
  Script: (s) => ["SCRIPT", s],
  Theme: (s) => ["THEME", s],
  DrawnMap: (s) => ["DRAWNMAP", s],
}

function sub<U extends { type: string; args: unknown[] }>(
  table: Table<U>,
  m: U,
): (string | number)[] {
  return (table[m.type as U["type"]] as (...a: unknown[]) => (string | number)[])(...m.args)
}

const CFG_TYPE: Record<string, GameCfg["type"]> = Object.fromEntries(
  Object.entries(GAME_CFG).map(([type, f]) => [
    String((f as (...a: unknown[]) => unknown[])("", "")[0]),
    type as GameCfg["type"],
  ]),
)

/** CFG message from wire name + values (data/netConfig.ts entries); null for unknown names */
export function cfgMessage(name: string, values: string[]): ClientMessage | null {
  const type = Object.hasOwn(CFG_TYPE, name) ? CFG_TYPE[name] : undefined
  if (!type) {
    return null
  }
  // shortcut: numeric args stay decimal strings, the serializer only joins them
  const args = name === "SCHEME" ? [values[0] ?? "", values.slice(1)] : values
  return { type: "Cfg", args: [{ type, args } as unknown as GameCfg] }
}

function teamLines(t: TeamInfo): (string | number)[] {
  const hogs = t.hedgehogs.flatMap((h) => [h.name, h.hat])
  return ["ADD_TEAM", t.name, t.color, t.grave, t.fort, t.voicePack, t.flag, t.difficulty, ...hogs]
}

const CLIENT: Table<ClientMessage> = {
  Ping: () => ["PING"],
  Pong: () => ["PONG"],
  Quit: (msg) => ["QUIT", ...opt(msg)],
  Global: (s) => cmd(`GLOBAL ${s}`),
  Watch: (id) => cmd(`WATCH ${id}`),
  ToggleServerRegisteredOnly: () => cmd("REGISTERED_ONLY"),
  SuperPower: () => cmd("SUPER_POWER"),
  Info: (nick) => cmd(`INFO ${nick}`),
  Help: () => cmd("HELP"),
  Nick: (nick, token) => ["NICK", nick, ...opt(token)],
  Proto: (n) => ["PROTO", n],
  Password: (hash, salt) => ["PASSWORD", hash, salt],
  LegacyPassword: (pw) => ["PASSWORD", pw],
  Checker: (proto, nick, pw) => ["CHECKER", proto, nick, pw],
  List: () => ["LIST"],
  Chat: (s) => ["CHAT", s],
  CreateRoom: (name, pw) => ["CREATE_ROOM", name, ...opt(pw)],
  JoinRoom: (name, pw) => ["JOIN_ROOM", name, ...opt(pw)],
  Follow: (nick) => ["FOLLOW", nick],
  Rnd: (opts) => cmd(["RND", ...opts].join(" ")),
  Kick: (nick) => ["KICK", nick],
  Ban: (nick, reason, t) => ["BAN", nick, reason, t],
  BanIp: (ip, reason, t) => ["BAN_IP", ip, reason, t],
  BanNick: (nick, reason, t) => ["BAN_NICK", nick, reason, t],
  RoomBan: (nick) => ["BAN", nick],
  BanList: () => ["BANLIST"],
  Unban: (s) => ["UNBAN", s],
  SetServerVar: (v) => ["SET_SERVER_VAR", ...sub(SERVER_VAR, v)],
  GetServerVar: () => ["GET_SERVER_VAR"],
  ClearAccountsCache: () => ["CLEAR_ACCOUNTS_CACHE"],
  RestartServer: () => cmd("RESTART_SERVER YES"),
  RestartServerConfirm: () => cmd("RESTART_SERVER"),
  Stats: () => cmd("STATS"),
  Part: (msg) => ["PART", ...opt(msg)],
  Cfg: (c) => ["CFG", ...sub(GAME_CFG, c)],
  AddTeam: teamLines,
  RemoveTeam: (name) => ["REMOVE_TEAM", name],
  SetHedgehogsNumber: (team, n) => ["HH_NUM", team, n],
  SetTeamColor: (team, c) => ["TEAM_COLOR", team, c],
  ToggleReady: () => ["TOGGLE_READY"],
  StartGame: () => ["START_GAME"],
  EngineMessage: (b64) => ["EM", b64],
  RoundFinished: () => ["ROUNDFINISHED"],
  ToggleRestrictJoin: () => ["TOGGLE_RESTRICT_JOINS"],
  ToggleRestrictTeams: () => ["TOGGLE_RESTRICT_TEAMS"],
  ToggleRegisteredOnly: () => ["TOGGLE_REGISTERED_ONLY"],
  RoomName: (s) => ["ROOM_NAME", s],
  Delegate: (nick) => cmd(`DELEGATE ${nick}`),
  TeamChat: (s) => ["TEAMCHAT", s],
  MaxTeams: (n) => cmd(`MAXTEAMS ${n}`),
  Fix: () => cmd("FIX"),
  Unfix: () => cmd("UNFIX"),
  Greeting: (s) => cmd(["GREETING", ...opt(s)].join(" ")),
  CallVote: (v) => cmd(["CALLVOTE", ...(v === null ? [] : sub(VOTE, v))].join(" ")),
  Vote: (b) => cmd(`VOTE ${yesNo(b)}`),
  ForceVote: (b) => cmd(`FORCE ${yesNo(b)}`),
  Save: (name, location) => cmd(`SAVE ${name} ${location}`),
  Delete: (name) => cmd(`DELETE ${name}`),
  SaveRoom: (name) => cmd(`SAVEROOM ${name}`),
  LoadRoom: (name) => cmd(`LOADROOM ${name}`),
  CheckerReady: () => ["READY"],
  CheckedOk: (info) => ["CHECKED", "OK", ...info],
  CheckedFail: (msg) => ["CHECKED", "FAIL", msg],
}

/** Serialize a client message (HwProtocolMessage::to_raw_protocol) */
export function clientToRaw(m: ClientMessage): string {
  return `${sub(CLIENT, m).join("\n")}\n\n`
}

// ---- parsing ----

export class ProtocolError extends Error {}

const U8 = 0xff
const U16 = 0xff_ff
const U32 = 0xff_ff_ff_ff

function exactly(l: string[], n: number): void {
  if (l.length !== n) {
    throw new ProtocolError(`${l[0]}: expected ${n - 1} arguments`)
  }
}

function str(l: string[], i: number): string {
  const s = l[i]
  if (s === undefined) {
    throw new ProtocolError(`${l[0]}: missing argument`)
  }
  return s
}

function int(l: string[], i: number, max: number): number {
  const s = str(l, i)
  const n = /^\d+$/u.test(s) ? Number(s) : Number.NaN
  if (Number.isNaN(n) || n > max) {
    throw new ProtocolError(`${l[0]}: bad number ${s}`)
  }
  return n
}

/**
 * n lines, the last one free text: an empty last argument merges with the
 * message terminator on the wire ("LEFT\nnick\n\n\n" reads as one argument),
 * so a missing last field means "".
 */
function textLast(l: string[], n: number): string {
  if (l.length !== n && l.length !== n - 1) {
    throw new ProtocolError(`${l[0]}: expected ${n - 1} arguments`)
  }
  return l[n - 1] ?? ""
}

type Parse = (l: string[]) => ServerMessage

/** message without arguments */
const bare =
  (
    type:
      | "Ping"
      | "Pong"
      | "LogonPassed"
      | "AdminAccess"
      | "Kicked"
      | "RunGame"
      | "RoundFinished"
      | "ReplayStart",
  ): Parse =>
  (l) => {
    exactly(l, 1)
    return { type, args: [] }
  }

/** one argument */
const one =
  (type: "Nick" | "Token" | "ServerAuth" | "Joining" | "TeamRemove" | "TeamAccepted"): Parse =>
  (l) => {
    exactly(l, 2)
    return { type, args: [str(l, 1)] }
  }

/** one free-text argument (may be empty) */
const freeText =
  (type: "Bye" | "RoomAbandoned" | "ServerMessage" | "Notice" | "Warning" | "Error"): Parse =>
  (l) => ({ type, args: [textLast(l, 2)] })

/** all remaining lines */
const list =
  (
    type:
      | "LobbyJoined"
      | "Rooms"
      | "RoomJoined"
      | "TeamAdd"
      | "ForwardEngineMessage"
      | "Info"
      | "ServerVars"
      | "BanList"
      | "Replay",
  ): Parse =>
  (l) => ({ type, args: [l.slice(1)] })

/** nick + free text */
const nickText =
  (type: "LobbyLeft" | "ChatMsg" | "RoomLeft"): Parse =>
  (l) => ({ type, args: [str(l, 1), textLast(l, 3)] })

/** name + u8 */
const nameU8 =
  (type: "TeamColor" | "HedgehogsNumber"): Parse =>
  (l) => {
    exactly(l, 3)
    return { type, args: [str(l, 1), int(l, 2, U8)] }
  }

const ROOM: Record<string, Parse> = {
  ADD: (l) => ({ type: "RoomAdd", args: [l.slice(2)] }),
  DEL: (l) => {
    exactly(l, 3)
    return { type: "RoomRemove", args: [str(l, 2)] }
  },
  UPD: (l) => ({ type: "RoomUpdated", args: [str(l, 2), l.slice(3)] }),
}

const SERVER: Record<string, Parse> = {
  PING: bare("Ping"),
  PONG: bare("Pong"),
  LOGONPASSED: bare("LogonPassed"),
  ADMIN_ACCESS: bare("AdminAccess"),
  KICKED: bare("Kicked"),
  RUN_GAME: bare("RunGame"),
  ROUND_FINISHED: bare("RoundFinished"),
  REPLAY_START: bare("ReplayStart"),
  REDIRECT: (l) => {
    exactly(l, 2)
    return { type: "Redirect", args: [int(l, 1, U16)] }
  },
  PROTO: (l) => {
    exactly(l, 2)
    return { type: "Proto", args: [int(l, 1, U16)] }
  },
  ROOM_CONTROL_ACCESS: (l) => {
    exactly(l, 2)
    return { type: "RoomControlAccess", args: [int(l, 1, U8) !== 0] }
  },
  CONNECTED: (l) => {
    exactly(l, 3)
    return { type: "Connected", args: [str(l, 1), int(l, 2, U32)] }
  },
  ASKPASSWORD: (l) => {
    if (l.length > 2) {
      throw new ProtocolError("ASKPASSWORD: too many arguments")
    }
    return { type: "AskPassword", args: [l[1] ?? ""] }
  },
  NICK: one("Nick"),
  TOKEN: one("Token"),
  SERVER_AUTH: one("ServerAuth"),
  JOINING: one("Joining"),
  REMOVE_TEAM: one("TeamRemove"),
  TEAM_ACCEPTED: one("TeamAccepted"),
  BYE: freeText("Bye"),
  ROOMABANDONED: freeText("RoomAbandoned"),
  SERVER_MESSAGE: freeText("ServerMessage"),
  NOTICE: freeText("Notice"),
  WARNING: freeText("Warning"),
  ERROR: freeText("Error"),
  "LOBBY:LEFT": nickText("LobbyLeft"),
  CHAT: nickText("ChatMsg"),
  LEFT: nickText("RoomLeft"),
  TEAM_COLOR: nameU8("TeamColor"),
  HH_NUM: nameU8("HedgehogsNumber"),
  CLIENT_FLAGS: (l) => ({ type: "ClientFlags", args: [str(l, 1), l.slice(2)] }),
  CFG: (l) => ({ type: "ConfigEntry", args: [str(l, 1), l.slice(2)] }),
  "LOBBY:JOINED": list("LobbyJoined"),
  ROOMS: list("Rooms"),
  JOINED: list("RoomJoined"),
  ADD_TEAM: list("TeamAdd"),
  EM: list("ForwardEngineMessage"),
  INFO: list("Info"),
  SERVER_VARS: list("ServerVars"),
  BANLIST: list("BanList"),
  REPLAY: list("Replay"),
  READY: (l) => ({ type: "LegacyReady", args: [true, l.slice(1)] }),
  NOT_READY: (l) => ({ type: "LegacyReady", args: [false, l.slice(1)] }),
  ROOM: (l) => {
    const parse = Object.hasOwn(ROOM, l[1] ?? "") ? ROOM[l[1] as string] : undefined
    if (!parse) {
      throw new ProtocolError(`ROOM: unknown subcommand ${l[1]}`)
    }
    return parse(l)
  },
}

/** Parse one server message (with or without its terminating empty line); mirrors parser::server_message. */
export function parseServerMessage(raw: string): ServerMessage {
  const text = raw.replace(/^\n+/u, "").replace(/\n\n$/u, "")
  const l = text.split("\n")
  const parse = Object.hasOwn(SERVER, l[0] as string) ? SERVER[l[0] as string] : undefined
  if (!parse) {
    throw new ProtocolError(`unknown server message: ${JSON.stringify(text.slice(0, 40))}`)
  }
  return parse(l)
}

export interface RoomInfo {
  flags: string
  name: string
  players: number
  teams: number
  owner: string
  map: string
  script: string
  scheme: string
  weapons: string
}

type RoomFields = [string, string, string, string, string, string, string, string, string]

/** ROOMS / ROOM ADD / ROOM UPD fields (proto 59: ROOM_INFO_FIELDS per room) → rooms */
export function parseRooms(fields: string[]): RoomInfo[] {
  const rooms: RoomInfo[] = []
  for (let i = 0; i + ROOM_INFO_FIELDS <= fields.length; i += ROOM_INFO_FIELDS) {
    const f = fields.slice(i, i + ROOM_INFO_FIELDS) as RoomFields
    rooms.push({
      flags: f[0],
      name: f[1],
      players: Number(f[2]),
      teams: Number(f[3]),
      owner: f[4],
      map: f[5],
      script: f[6],
      scheme: f[7],
      weapons: f[8],
    })
  }
  return rooms
}

/** Splits the server's text stream into messages; feed decoded text in any chunks, get raw complete messages. */
export class MessageReader {
  private buffer = ""

  feed(chunk: string): string[] {
    this.buffer += chunk
    const out: string[] = []
    while (true) {
      this.buffer = this.buffer.replace(/^\n+/u, "")
      const end = this.buffer.indexOf("\n\n")
      if (end < 0) {
        break
      }
      out.push(this.buffer.slice(0, end + 2))
      this.buffer = this.buffer.slice(end + 2)
    }
    return out
  }
}

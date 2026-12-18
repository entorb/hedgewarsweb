import { describe, expect, it } from "vitest"
import { newTeam } from "../../../data/teams.ts"
import type { RoomInfo, ServerMessage } from "../../../net/protocol.ts"
import {
  allReady,
  CHAT_MAX,
  createLobby,
  isMaster,
  isReady,
  pushChat,
  reduce,
  requestTeam,
  roomInGame,
} from "../lobbyState.ts"
import { DEFAULT_SERVER, serverUrl } from "../serverUrl.ts"

const room = (name: string, players = "1"): string[] => [
  "-",
  name,
  players,
  "0",
  "bob",
  "Map",
  "Normal",
  "Default",
  "Default",
]
const run = (s: ReturnType<typeof createLobby>, ...ms: ServerMessage[]): void => {
  for (const m of ms) {
    reduce(s, m)
  }
}

describe("lobbyState", () => {
  it("shows the server greeting once across reconnects", () => {
    const s = createLobby("me")
    const hi: ServerMessage = { type: "ServerMessage", args: ["hi"] }
    run(s, hi, { type: "ChatMsg", args: ["a", "x"] }, hi)
    expect(s.lobbyChat.map((l) => l.text)).toEqual(["hi", "x"])
    // still once after the chat cap dropped it
    for (let i = 0; i < 300; i++) {
      run(s, { type: "ChatMsg", args: ["a", "y"] })
    }
    run(s, { type: "Connected", args: ["Hedgewars", 59] }, hi)
    expect(s.lobbyChat.some((l) => l.text === "hi")).toBe(false)
  })

  it("tracks rooms: list, add, update with rename, delete", () => {
    const s = createLobby("me")
    run(
      s,
      { type: "Rooms", args: [[...room("a"), ...room("b")]] },
      { type: "RoomAdd", args: [room("c")] },
      { type: "RoomUpdated", args: ["b", room("b2", "3")] },
      { type: "RoomRemove", args: ["a"] },
    )
    expect(s.rooms.map((r) => [r.name, r.players])).toEqual([
      ["b2", 3],
      ["c", 1],
    ])
    expect(roomInGame({ ...(s.rooms[0] as RoomInfo), flags: "g" })).toBe(true)
  })

  it("tracks lobby players", () => {
    const s = createLobby("me")
    run(
      s,
      { type: "LobbyJoined", args: [["me", "x"]] },
      { type: "LobbyJoined", args: [["x", "y"]] },
      { type: "LobbyLeft", args: ["x", "bye"] },
    )
    expect(s.players).toEqual(["me", "y"])
  })

  it("enters a room on own JOINED, routes chat, flags, rename and leave", () => {
    const s = createLobby("me")
    s.pendingRoom = "r1"
    run(s, { type: "ChatMsg", args: ["x", "lobby hi"] })
    run(
      s,
      { type: "ClientFlags", args: ["+u", ["bob"]] },
      { type: "RoomJoined", args: [["bob", "me"]] },
      { type: "ClientFlags", args: ["+h", ["bob"]] },
      { type: "ClientFlags", args: ["+r", ["me"]] },
      { type: "ChatMsg", args: ["bob", "room hi"] },
      { type: "RoomJoined", args: [["zed"]] },
      { type: "RoomLeft", args: ["bob", "x"] },
      { type: "RoomUpdated", args: ["r1", room("r2")] },
    )
    expect(s.room).toEqual({ name: "r2", members: ["me", "zed"] })
    expect(isMaster(s, "bob")).toBe(true)
    expect(isReady(s, "me")).toBe(true)
    expect(s.lobbyChat).toEqual([{ nick: "x", text: "lobby hi" }])
    expect(s.roomChat).toEqual([{ nick: "bob", text: "room hi" }])
    run(s, { type: "Kicked", args: [] })
    expect(s.room).toBeNull()
    expect(s.roomChat).toEqual([])
    expect(isMaster(s, "bob")).toBe(false)
    expect(s.flags.get("bob")?.has("u")).toBe(true)
  })

  it("ignores JOINED of others while in the lobby, numeric notices; shows warnings", () => {
    const s = createLobby("me")
    run(
      s,
      { type: "RoomJoined", args: [["other"]] },
      { type: "Notice", args: ["0"] },
      { type: "Warning", args: ["Room exists"] },
    )
    expect(s.room).toBeNull()
    expect(s.lobbyChat).toEqual([{ nick: "", text: "Room exists" }])
  })

  it("keeps the chat log bounded", () => {
    const log: { nick: string; text: string }[] = []
    for (let i = 0; i < CHAT_MAX + 5; i += 1) {
      pushChat(log, { nick: "a", text: String(i) })
    }
    expect(log).toHaveLength(CHAT_MAX)
    expect(log[0]?.text).toBe("5")
  })
})

describe("serverUrl", () => {
  it("uses ?server= for ws(s) urls, else the default", () => {
    expect(serverUrl("?server=ws://127.0.0.1:19010")).toBe("ws://127.0.0.1:19010")
    expect(serverUrl("?server=javascript:1")).toBe(DEFAULT_SERVER)
    expect(serverUrl("")).toBe(DEFAULT_SERVER)
  })
})

describe("room config", () => {
  it("stores CFG entries and clears them on leaving", () => {
    const s = createLobby("me")
    run(
      s,
      { type: "ConfigEntry", args: ["FULLMAPCONFIG", ["12", "+maze+", "1", "2", "seed", "0"]] },
      { type: "ConfigEntry", args: ["THEME", ["Nature"]] },
    )
    expect(s.config.get("MAPGEN")).toEqual(["1"])
    expect(s.config.get("THEME")).toEqual(["Nature"])
    run(s, { type: "Kicked", args: [] })
    expect(s.config.size).toBe(0)
  })
})

describe("lobbyState teams", () => {
  const fields = (name: string, owner: string): string[] => [
    name,
    "g",
    "f",
    "v",
    "fl",
    owner,
    "0",
    ...Array.from({ length: 16 }, () => "x"),
  ]

  it("keeps server order: own team on TEAM_ACCEPTED, others on ADD_TEAM; color/hogs/remove", () => {
    const s = createLobby("me")
    run(s, { type: "RoomJoined", args: [["me"]] })
    run(s, { type: "TeamAdd", args: [fields("Theirs", "bob")] })
    requestTeam(s, newTeam("Mine"))
    run(
      s,
      { type: "TeamAccepted", args: ["Mine"] },
      { type: "TeamColor", args: ["Mine", 2] },
      { type: "HedgehogsNumber", args: ["Mine", 6] },
    )
    expect(s.teams.map((t) => [t.team.name, t.owner, t.color, t.hogCount])).toEqual([
      ["Theirs", "bob", 0, 4],
      ["Mine", "me", 2, 6],
    ])
    expect(s.pendingTeams).toHaveLength(0)
    run(s, { type: "TeamRemove", args: ["Theirs"] })
    expect(s.teams.map((t) => t.team.name)).toEqual(["Mine"])
    run(s, { type: "Kicked", args: [] })
    expect(s.teams).toHaveLength(0)
  })

  it("allReady needs every member ready", () => {
    const s = createLobby("me")
    run(
      s,
      { type: "RoomJoined", args: [["me", "bob"]] },
      { type: "ClientFlags", args: ["+r", ["me"]] },
    )
    expect(allReady(s)).toBe(false)
    run(s, { type: "ClientFlags", args: ["+r", ["bob"]] })
    expect(allReady(s)).toBe(true)
  })
})

// Protocol codec against golden vectors exported from server/hedgewars-network-protocol
// (src/tests/golden.rs, regenerate: see src/net/AGENTS.md).
import { describe, expect, it } from "vitest"
import {
  type ClientMessage,
  cfgMessage,
  clientToRaw,
  MessageReader,
  ProtocolError,
  parseRooms,
  parseServerMessage,
  ROOM_INFO_FIELDS,
} from "../protocol.ts"
import golden from "./protocol-golden.json" with { type: "json" }

const vectors = golden as unknown as {
  client: { msg: ClientMessage; raw: string }[]
  server: { msg: unknown; raw: string }[]
}

describe("protocol golden vectors", () => {
  it.each(vectors.client.map((g, i) => [i, g.msg.type, g] as const))(
    "client %i %s",
    (_i, _t, g) => {
      expect(clientToRaw(g.msg)).toBe(g.raw)
    },
  )

  it.each(vectors.server.map((g, i) => [i, (g.msg as { type: string }).type, g] as const))(
    "server %i %s",
    (_i, _t, g) => {
      expect(parseServerMessage(g.raw)).toEqual(g.msg)
      // tolerant to a missing terminator and leading empty lines, like the Rust parser
      expect(parseServerMessage(`\n${g.raw.slice(0, -2)}`)).toEqual(g.msg)
    },
  )
})

describe("protocol parser", () => {
  it("rejects unknown and malformed messages", () => {
    expect(() => parseServerMessage("FOO\n\n")).toThrow(ProtocolError)
    expect(() => parseServerMessage("PING\nx\n\n")).toThrow(ProtocolError)
    expect(() => parseServerMessage("PROTO\nabc\n\n")).toThrow(ProtocolError)
    expect(() => parseServerMessage("TEAM_COLOR\nt\n256\n\n")).toThrow(ProtocolError)
    expect(() => parseServerMessage("ROOM\nXYZ\n\n")).toThrow(ProtocolError)
  })

  it("reads an empty last text argument (it merges with the terminator)", () => {
    expect(parseServerMessage("LEFT\nbob\n\n\n")).toEqual({ type: "RoomLeft", args: ["bob", ""] })
    expect(parseServerMessage("BYE\n\n")).toEqual({ type: "Bye", args: [""] })
  })

  it("splits proto 59 room lists into 9 fields per room", () => {
    const one = ["-", "r1", "2", "1", "alice", "+rnd+", "Normal", "Default", "Default"]
    const rooms = parseRooms([...one, ...one.map((f) => (f === "r1" ? "r2" : f))])
    expect(ROOM_INFO_FIELDS).toBe(9)
    expect(rooms.map((r) => r.name)).toEqual(["r1", "r2"])
    expect(rooms[0]).toMatchObject({ players: 2, teams: 1, owner: "alice", weapons: "Default" })
  })
})

describe("MessageReader", () => {
  const stream = vectors.server.map((g) => g.raw).join("")
  const expected = vectors.server.map((g) => g.raw)

  it.each([1, 2, 3, 7, 64, stream.length])("chunks of %i chars", (size) => {
    const reader = new MessageReader()
    const out: string[] = []
    for (let i = 0; i < stream.length; i += size) {
      out.push(...reader.feed(stream.slice(i, i + size)))
    }
    expect(out).toEqual(expected)
  })

  it("skips leading empty lines and keeps partial frames", () => {
    const reader = new MessageReader()
    expect(reader.feed("\n\nPI")).toEqual([])
    expect(reader.feed("NG\n")).toEqual([])
    expect(reader.feed("\nPONG\n\n")).toEqual(["PING\n\n", "PONG\n\n"])
  })
})

describe("cfgMessage", () => {
  it("serializes netConfig entries as CFG", () => {
    const raw = (name: string, v: string[]): string | undefined => {
      const m = cfgMessage(name, v)
      return m ? clientToRaw(m) : undefined
    }
    expect(raw("MAPGEN", ["5"])).toBe("CFG\nMAPGEN\n5\n\n")
    expect(raw("SCHEME", ["Default", "false", "!"])).toBe("CFG\nSCHEME\nDefault\nfalse\n!\n\n")
    expect(raw("AMMO", ["Default", "93"])).toBe("CFG\nAMMO\nDefault\n93\n\n")
    expect(raw("FULLMAPCONFIG", [])).toBeUndefined()
  })
})

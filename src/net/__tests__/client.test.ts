import { type ChildProcess, spawn } from "node:child_process"
import { existsSync } from "node:fs"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { NetClient, type NetEvents, type NetSocket, type NetState } from "../client.ts"
import type { ServerMessage } from "../protocol.ts"

class FakeSocket implements NetSocket {
  static readonly all: FakeSocket[] = []
  binaryType = "blob"
  readyState = 1
  sent: string[] = []
  onmessage: ((e: { data: unknown }) => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  constructor(_url: string) {
    FakeSocket.all.push(this)
  }
  send = (data: string): void => {
    this.sent.push(data)
  }
  close = (): void => {
    if (this.readyState !== 3) {
      this.readyState = 3
      this.onclose?.()
    }
  }
  /** server → client, as UTF-8 bytes split in two chunks */
  serve(raw: string): void {
    const bytes = new TextEncoder().encode(raw)
    const mid = Math.floor(bytes.length / 2)
    this.onmessage?.({ data: bytes.slice(0, mid).buffer })
    this.onmessage?.({ data: bytes.slice(mid).buffer })
  }
}

const last = (): FakeSocket => FakeSocket.all.at(-1) as FakeSocket

function fakeClient(nick = "me"): { client: NetClient; states: NetState[] } {
  const client = new NetClient({ url: "ws://x", nick, socket: FakeSocket, random: () => 0.5 })
  const states: NetState[] = []
  client.on("state", (s) => states.push(s))
  return { client, states }
}

function welcome(ws: FakeSocket, nick: string): FakeSocket {
  ws.serve("CONNECTED\nHedgewars server\n1\n\n")
  ws.serve(`LOBBY:JOINED\n${nick}\n\n`)
  return ws
}

function login(client: NetClient): FakeSocket {
  client.connect()
  return welcome(last(), client.nick)
}

describe("NetClient (fake socket)", () => {
  beforeEach(() => {
    FakeSocket.all.length = 0
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it("logs in with NICK + PROTO 59 and reaches the lobby", () => {
    const { client, states } = fakeClient("hög")
    const ws = login(client)
    expect(ws.binaryType).toBe("arraybuffer")
    expect(ws.sent).toEqual(["NICK\nhög\n\n", "PROTO\n59\n\n"])
    expect(states).toEqual(["connecting", "login", "lobby"])
    expect(client.serverVersion).toBe(1)
  })

  it("answers PING, forwards messages, tracks room and game state", () => {
    const { client, states } = fakeClient()
    const ws = login(client)
    const seen: ServerMessage["type"][] = []
    client.on("message", (m) => seen.push(m.type))
    ws.serve("PING\n\n")
    expect(ws.sent.at(-1)).toBe("PONG\n\n")
    ws.serve("JOINED\nme\n\n")
    ws.serve("RUN_GAME\n\n")
    ws.serve("ROUND_FINISHED\n\n")
    client.leaveRoom()
    expect(ws.sent.at(-1)).toBe("PART\n\n")
    expect(seen).toEqual(["Ping", "RoomJoined", "RunGame", "RoundFinished"])
    expect(states.slice(3)).toEqual(["room", "game", "room", "lobby"])
  })

  it("delivers to all listeners when one unsubscribes, drops a frame's rest after disconnect", () => {
    const { client, states } = fakeClient()
    const ws = login(client)
    const seen: string[] = []
    const off = client.on("message", () => off())
    client.on("message", (m) => seen.push(m.type))
    client.on("state", (s) => {
      if (s === "room") {
        client.disconnect()
      }
    })
    ws.onmessage?.({ data: "JOINED\nme\n\nRUN_GAME\n\n" })
    expect(seen).toEqual(["RoomJoined"])
    expect(states.at(-1)).toBe("disconnected")
  })

  it("reports nick taken and password requests without answering", () => {
    const { client } = fakeClient()
    client.connect()
    const ws = last()
    const events: string[] = []
    client.on("nickTaken", (n) => events.push(`taken ${n}`))
    client.on("askPassword", (s) => events.push(`pw ${s}`))
    ws.serve("CONNECTED\nx\n1\n\nNOTICE\n0\n\n")
    client.setNick("me2")
    ws.serve("ASKPASSWORD\nsalt\n\n")
    expect(events).toEqual(["taken me", "pw salt"])
    expect(ws.sent.at(-1)).toBe("NICK\nme2\n\n")
  })

  it("BYE is final, explicit disconnect sends QUIT and stops", () => {
    vi.useFakeTimers()
    const { client } = fakeClient()
    const gone: NetEvents["disconnected"][] = []
    client.on("disconnected", (d) => gone.push(d))
    const ws = login(client)
    ws.serve("BYE\nReconnected too fast\n\n")
    ws.close()
    vi.advanceTimersByTime(600_000)
    expect(FakeSocket.all).toHaveLength(1)
    const ws2 = login(client)
    client.disconnect("later")
    expect(ws2.sent.at(-1)).toBe("QUIT\nlater\n\n")
    expect(client.state).toBe("disconnected")
    expect(gone).toEqual([
      { reason: "Reconnected too fast", reconnectMs: null },
      { reason: "later", reconnectMs: null },
    ])
  })

  it("reconnects with exponential backoff, reset after login, aborted by disconnect", () => {
    vi.useFakeTimers()
    const { client } = fakeClient()
    const delays: (number | null)[] = []
    client.on("disconnected", (d) => delays.push(d.reconnectMs))
    login(client).close()
    vi.advanceTimersByTime(4999)
    expect(FakeSocket.all).toHaveLength(1)
    vi.advanceTimersByTime(1)
    last().close() // failed before CONNECTED
    vi.advanceTimersByTime(10_000)
    welcome(last(), "me").close()
    expect(client.state).toBe("disconnected")
    client.disconnect()
    vi.advanceTimersByTime(600_000)
    expect(FakeSocket.all).toHaveLength(3)
    expect(delays).toEqual([5000, 10_000, 5000, null])
  })
})

const BIN = "/tmp/hedgewarsweb/release/hedgewars-server"

/** resolves on the first event payload matching pred */
function until<K extends keyof NetEvents>(
  client: NetClient,
  event: K,
  pred: (p: NetEvents[K]) => boolean,
): Promise<NetEvents[K]> {
  return new Promise((resolve) => {
    const off = client.on(event, (p) => {
      if (pred(p)) {
        off()
        resolve(p)
      }
    })
  })
}

async function online(nick: string): Promise<NetClient> {
  for (let i = 0; i < 50; i++) {
    const client = new NetClient({ url: "ws://127.0.0.1:19010", nick })
    const result = Promise.race([
      until(client, "state", (s) => s === "lobby"),
      until(client, "disconnected", () => true),
    ])
    client.connect()
    if ((await result) === "lobby") {
      return client
    }
    client.disconnect()
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error(`${nick}: no lobby`)
}

describe.skipIf(!existsSync(BIN))("NetClient against the local server", () => {
  let server: ChildProcess
  const clients: NetClient[] = []

  beforeAll(() => {
    server = spawn(BIN, ["--port", "19631", "--ws-port", "19010", "--reconnect-limit=off"], {
      stdio: "ignore",
    })
  })
  afterAll(() => {
    for (const c of clients) {
      c.disconnect()
    }
    server.kill()
  })

  it("two clients meet in the lobby, share a room and chat", async () => {
    const alice = await online("alice")
    clients.push(alice)
    const bobSeen = until(
      alice,
      "message",
      (m) => m.type === "LobbyJoined" && m.args[0].includes("bob"),
    )
    const bob = await online("bob")
    clients.push(bob)
    await bobSeen

    const aliceIn = until(alice, "state", (s) => s === "room")
    alice.send({ type: "CreateRoom", args: ["net test", null] })
    await aliceIn
    const bobIn = until(bob, "state", (s) => s === "room")
    bob.send({ type: "JoinRoom", args: ["net test", null] })
    await bobIn

    const chat = until(alice, "message", (m) => m.type === "ChatMsg")
    bob.send({ type: "Chat", args: ["hi 🦔"] })
    expect((await chat).args).toEqual(["bob", "hi 🦔"])
  }, 15_000)
})

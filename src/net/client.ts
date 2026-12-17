// WebSocket client for the game server: login, lobby, room/game state, ping, reconnect.
// Port of the login/lobby parts of HedgewarsWeb (github.com/TheChosenOne1984/HedgewarsWeb)
// web/src/lib/net/client.ts (GPLv2) and original/QTfrontend/net/newnetclient.cpp (HWNewNet::ParseCmd).
// Room/team/config logic lives in the callers ("message" event); this only tracks the state.

import {
  type ClientMessage,
  clientToRaw,
  MessageReader,
  PROTOCOL_VERSION,
  parseServerMessage,
  type ServerMessage,
} from "./protocol.ts"

export type NetState = "disconnected" | "connecting" | "login" | "lobby" | "room" | "game"

export interface NetEvents {
  state: NetState
  /** every parsed server message, after the client's own handling */
  message: ServerMessage
  /** NOTICE 0: nick in use, answer with setNick() */
  nickTaken: string
  /** ASKPASSWORD (registered nick) with the server salt; no automatic answer */
  askPassword: string
  alert: { level: "notice" | "warning" | "error"; text: string }
  /** reconnectMs = null: final (explicit disconnect, BYE) */
  disconnected: { reason: string; reconnectMs: number | null }
}

/** the part of the WebSocket API the client uses (browser and Node 22+ global WebSocket) */
export interface NetSocket {
  binaryType: string
  readyState: number
  send: (data: string) => void
  close: () => void
  onmessage: ((e: { data: unknown }) => void) | null
  onclose: (() => void) | null
  onerror: (() => void) | null
}

export interface NetClientOptions {
  url: string
  nick: string
  socket?: new (url: string) => NetSocket
  /** first reconnect delay; doubles per failed attempt up to maxBackoffMs, ±25 % jitter */
  backoffMs?: number
  maxBackoffMs?: number
  random?: () => number
}

const OPEN = 1
/** BYE reasons after which reconnecting makes sense (anything else: ban, kick, "Reconnected too fast" …).
 * Server join limit per IP (joins_monitor.rs): < 3 in 30 s, < 4 in 60 s, < 6 in 10 min; the 5 s → 120 s backoff
 * keeps the first five retries within it. */
const TRANSIENT_BYE = new Set(["Ping timeout"])

type Listener<T> = (payload: T) => void

export class NetClient {
  state: NetState = "disconnected"
  nick: string
  serverVersion = 0

  private readonly opts: Required<NetClientOptions>
  private ws: NetSocket | null = null
  private reader = new MessageReader()
  private decoder = new TextDecoder()
  private attempt = 0
  private timer: ReturnType<typeof setTimeout> | undefined
  /** BYE reason of the current socket, null = closed without BYE */
  private byeReason: string | null = null
  private readonly listeners: { [K in keyof NetEvents]?: Listener<NetEvents[K]>[] } = {}
  private readonly handlers: {
    [K in ServerMessage["type"]]?: (m: Extract<ServerMessage, { type: K }>) => void
  } = {
    Connected: (m) => this.onConnected(m.args[1]),
    Nick: (m) => {
      this.nick = m.args[0]
    },
    Ping: () => this.send({ type: "Pong", args: [] }),
    Bye: (m) => {
      this.byeReason = m.args[0]
    },
    AskPassword: (m) => this.emit("askPassword", m.args[0]),
    LobbyJoined: (m) => this.onLobbyJoined(m.args[0]),
    Notice: (m) => this.onNotice(m.args[0]),
    Warning: (m) => this.emit("alert", { level: "warning", text: m.args[0] }),
    Error: (m) => this.emit("alert", { level: "error", text: m.args[0] }),
    // own JOINED after CREATE_ROOM / JOIN_ROOM (no JOINING for the own client)
    RoomJoined: (m) => {
      if (this.state === "lobby" && m.args[0].includes(this.nick)) {
        this.setState("room")
      }
    },
    Kicked: () => this.setState("lobby"),
    RoomAbandoned: () => this.setState("lobby"),
    RunGame: () => this.setState("game"),
    RoundFinished: () => {
      if (this.state === "game") {
        this.setState("room")
      }
    },
  }

  constructor(options: NetClientOptions) {
    this.opts = {
      socket: globalThis.WebSocket as unknown as new (url: string) => NetSocket,
      backoffMs: 5000,
      maxBackoffMs: 120_000,
      random: Math.random,
      ...options,
    }
    this.nick = options.nick
  }

  on<K extends keyof NetEvents>(event: K, fn: Listener<NetEvents[K]>): () => void {
    const list = (this.listeners[event] ?? []) as Listener<NetEvents[K]>[]
    this.listeners[event] = list as (typeof this.listeners)[K]
    list.push(fn)
    return () => {
      list.splice(list.indexOf(fn) >>> 0, 1)
    }
  }

  private emit<K extends keyof NetEvents>(event: K, payload: NetEvents[K]): void {
    // snapshot: a listener unsubscribing itself must not skip the next one
    for (const fn of ((this.listeners[event] ?? []) as Listener<NetEvents[K]>[]).slice()) {
      fn(payload)
    }
  }

  private setState(state: NetState): void {
    if (this.state !== state) {
      this.state = state
      this.emit("state", state)
    }
  }

  connect(): void {
    clearTimeout(this.timer)
    this.ws?.close()
    this.reader = new MessageReader()
    this.decoder = new TextDecoder()
    this.byeReason = null
    const ws = new this.opts.socket(this.opts.url)
    ws.binaryType = "arraybuffer"
    ws.onmessage = (e) => {
      if (ws === this.ws) {
        this.receive(ws, e.data)
      }
    }
    ws.onclose = () => {
      if (ws === this.ws) {
        this.closed()
      }
    }
    ws.onerror = () => {
      if (ws === this.ws) {
        ws.close()
      }
    }
    this.ws = ws
    this.setState("connecting")
  }

  /** explicit disconnect: QUIT, no reconnect */
  disconnect(reason = "bye"): void {
    clearTimeout(this.timer)
    this.send({ type: "Quit", args: [reason] })
    this.finish(reason, null)
  }

  send(message: ClientMessage): void {
    if (this.ws?.readyState === OPEN) {
      this.ws.send(clientToRaw(message))
    }
  }

  /** retry login with another nick after "nickTaken" */
  setNick(nick: string): void {
    this.nick = nick
    this.send({ type: "Nick", args: [nick, null] })
  }

  /** PART: the server sends nothing back to the leaver (newnetclient.cpp partRoom) */
  leaveRoom(message: string | null = null): void {
    this.send({ type: "Part", args: [message] })
    this.setState("lobby")
  }

  private receive(ws: NetSocket, data: unknown): void {
    const text =
      typeof data === "string" ? data : this.decoder.decode(data as ArrayBuffer, { stream: true })
    for (const raw of this.reader.feed(text)) {
      // a listener may have disconnected or reconnected: drop the rest of this frame
      if (ws !== this.ws) {
        return
      }
      let msg: ServerMessage
      try {
        msg = parseServerMessage(raw)
      } catch (e) {
        this.emit("alert", { level: "error", text: (e as Error).message })
        continue
      }
      ;(this.handlers[msg.type] as ((m: ServerMessage) => void) | undefined)?.(msg)
      this.emit("message", msg)
    }
  }

  private closed(): void {
    const reason = this.byeReason ?? "Connection closed"
    const final = this.byeReason !== null && !TRANSIENT_BYE.has(this.byeReason)
    if (final) {
      this.finish(reason, null)
      return
    }
    const { backoffMs, maxBackoffMs, random } = this.opts
    const delay = Math.min(maxBackoffMs, backoffMs * 2 ** this.attempt) * (0.75 + 0.5 * random())
    this.attempt++
    this.ws = null
    // timer first: a listener calling disconnect() must be able to cancel it
    this.timer = setTimeout(() => this.connect(), delay)
    this.setState("disconnected")
    this.emit("disconnected", { reason, reconnectMs: delay })
  }

  private finish(reason: string, reconnectMs: null): void {
    const ws = this.ws
    this.ws = null
    ws?.close()
    this.setState("disconnected")
    this.emit("disconnected", { reason, reconnectMs })
  }

  // ---- server message handlers ----

  private onConnected(version: number): void {
    this.serverVersion = version
    this.setState("login")
    this.send({ type: "Nick", args: [this.nick, null] })
    this.send({ type: "Proto", args: [PROTOCOL_VERSION] })
  }

  private onLobbyJoined(nicks: string[]): void {
    if (this.state === "login" && nicks.includes(this.nick)) {
      this.attempt = 0
      this.setState("lobby")
    }
  }

  private onNotice(text: string): void {
    if (text === "0" && this.state === "login") {
      this.emit("nickTaken", this.nick)
    } else {
      this.emit("alert", { level: "notice", text })
    }
  }
}

// Port of the uIO.pas engine message queue (AddCmd, ParseIPCCommand, NetGetNextCmd, SendIPC,
// FlushMessages): net games (gmtNet) and demo replay. Wire format = hwengine IPC: [len][body][BE16 GameTicks].
import { doPut, ParseCommand } from "./commands.ts"
import { cMaxSlotIndex } from "./consts.ts"
import { emit } from "./events.ts"
import { TGameType } from "./types.ts"
import { vars } from "./variables.ts"

interface TCmd {
  str: string
  loTime: number
}

// uIO.pas:31 (Pascal hiTicks/lastTurnChecksum/isInLag/UserNick live in uVariables)
export const ipcState = {
  hiTicks: 0,
  queue: [] as TCmd[],
  lastTurnChecksum: 0,
  isInLag: false,
  flushDelayTicks: 0,
  sendCount: 0,
  socket: "",
  /** our nick (Pascal --nick): a team owned by it becomes local again on teamback */
  UserNick: "",
}

export function initIPC(): void {
  Object.assign(ipcState, {
    hiTicks: 0,
    queue: [],
    lastTurnChecksum: 0,
    isInLag: false,
    flushDelayTicks: 0,
    sendCount: 0,
    socket: "",
    UserNick: "",
  })
}

const cSendEmptyPacketTime = 1000
const desync = (reason: string): void => emit({ type: "desync", reason })

const be32 = (s: string, at: number): number =>
  (s.charCodeAt(at) << 24) | // NOSONAR
  (s.charCodeAt(at + 1) << 16) | // NOSONAR
  (s.charCodeAt(at + 2) << 8) | // NOSONAR
  s.charCodeAt(at + 3) // NOSONAR
const w32 = (x: number): string =>
  String.fromCodePoint((x >>> 24) & 0xff, (x >>> 16) & 0xff, (x >>> 8) & 0xff, x & 0xff)

const syncedChars = new Set("+#LlRrUuDdZzAaSjJ,cNpPwt12345fg")
// uIO.pas:293
function isSyncedCommand(c: string): boolean {
  const code = c.charCodeAt(0) // NOSONAR
  return syncedChars.has(c) || (code >= 128 && code <= 128 + cMaxSlotIndex)
}

// uIO.pas:316. IPCSock is nil outside net games here (no frontend demo recorder): emits only for gmtNet.
// shortcut: sendBuffer batching is left to the host (12d2 sends one EM per frame), only its keepalive count is kept.
export function SendIPC(s: string): void {
  if (vars.GameType !== TGameType.gmtNet) return
  const t = vars.GameTicks & 0xff_ff
  const m = s.slice(0, 251) + String.fromCodePoint(t >> 8, t & 0xff)
  const c = m[0] ?? ""
  if (isSyncedCommand(c)) {
    ipcState.sendCount += m.length + 1
    if (c === "N" || c === "#") flushBuffer()
  }
  emit({ type: "ipc", msg: String.fromCodePoint(m.length) + m })
}

// uIO.pas:306
function flushBuffer(): void {
  ipcState.flushDelayTicks = 0
  ipcState.sendCount = 0
}

// uIO.pas:351
export const SendIPCXY = (cmd: string, X: number, Y: number): void => SendIPC(cmd + w32(X) + w32(Y))

// uIO.pas:377 keepalive: '+' when nothing synced was sent for cSendEmptyPacketTime ms (Lag = real ms)
export function FlushMessages(Lag: number): void {
  ipcState.flushDelayTicks += Lag
  if (ipcState.flushDelayTicks < cSendEmptyPacketTime) return
  if (ipcState.sendCount === 0) SendIPC("+")
  flushBuffer()
}

// uIO.pas:72 AddCmd: a pending '+' is overwritten by the next command, except these
const noOverwrite = new Set(["F", "G", "s", "h", "b"])
function AddCmd(loTime: number, str: string): void {
  const q = ipcState.queue
  const cmd = { loTime, str: str.startsWith("F") || str.startsWith("G") ? str : str.slice(0, -2) }
  if (q.at(-1)?.str[0] === "+" && !noOverwrite.has(str[0] ?? "")) q[q.length - 1] = cmd
  else q.push(cmd)
}

// uIO.pas:147: frontend-only messages (config, ping, pause) are not queued
const processed = new Set(["!", "?", "e", "E", "W", "M", "o", "T", "V", "v", "I"])
// uIO.pas:147 one message body (without length byte). shortcut: net chat 's'/'b' is dropped (the net UI shows chat).
export function ParseIPCCommand(s: string): void {
  const c = s[0] ?? ""
  if (processed.has(c)) return
  if ((c === "s" || c === "b") && vars.GameType === TGameType.gmtNet) return
  AddCmd((s.charCodeAt(s.length - 2) << 8) | s.charCodeAt(s.length - 1), s) // NOSONAR
}

// uIO.pas:222 IPCCheckSock: remote bytes (latin1, any chunking) → framed messages
export function ipcReceive(data: string): void {
  let b = ipcState.socket + data
  while (b.length > 1 && b.length > b.charCodeAt(0) /* NOSONAR */) {
    ParseIPCCommand(b.slice(1, 1 + b.charCodeAt(0))) // NOSONAR
    b = b.slice(1 + b.charCodeAt(0)) // NOSONAR
  }
  ipcState.socket = b
}

// uIO.pas:389 NetGetNextCmd letter → command. 'P' remote cursor and 's'/'b' chat: view only.
const simple: Record<string, string> = {
  L: "+left",
  l: "-left",
  R: "+right",
  r: "-right",
  U: "+up",
  u: "-up",
  D: "+down",
  d: "-down",
  Z: "+precise",
  z: "-precise",
  A: "+attack",
  a: "-attack",
  S: "switch",
  j: "ljump",
  J: "hjump",
  ",": "skip",
}
const nop = (): void => undefined
const rest = (s: string): string => s.slice(1)
const handlers: Record<string, (s: string) => void> = {
  "+": nop,
  s: nop,
  b: nop,
  P: nop,
  "#": () => {
    ipcState.hiTicks++
  },
  N: (s) => {
    ipcState.lastTurnChecksum = be32(s, 1) >>> 0
  },
  c: (s) => ParseCommand(`gencmd ${rest(s)}`, true),
  h: (s) => ParseCommand(`hogsay ${rest(s)}`, true),
  w: (s) => ParseCommand(`setweap ${s[1]}`, true),
  t: (s) => ParseCommand(`taunt ${s[1]}`, true),
  p: (s) => doPut(be32(s, 1), be32(s, 5)),
  F: (s) => ParseCommand(`teamgone u${rest(s)}`, true),
  G: (s) => ParseCommand(`teamback u${rest(s)}`, true),
  f: (s) => ParseCommand(`teamgone s${rest(s)}`, true),
  g: (s) => ParseCommand(`teamback s${rest(s)}`, true),
}
function runCmd(s: string): void {
  const c = s[0] ?? ""
  const code = s.charCodeAt(0) // NOSONAR
  const simpleCmd = simple[c]
  const handler = handlers[c]
  if (simpleCmd) ParseCommand(simpleCmd, true)
  else if (handler) handler(s)
  else if (c >= "1" && c <= "5") ParseCommand(`timer ${c}`, true)
  else if (code >= 128 && code <= 128 + cMaxSlotIndex)
    ParseCommand(`slot ${String.fromCodePoint(code - 79)}`, true)
  else throw new Error(`Unexpected protocol command: ${JSON.stringify(c)}`)
}

const untimed = new Set(["s", "h", "#", "b", "F", "G"])
const hasGone = (): boolean => vars.CurrentTeam?.hasGone === true
// uIO.pas:389: runs every command due at this tick; sets isInLag when the remote queue is empty
export function NetGetNextCmd(): void {
  const q = ipcState.queue
  let tmpflag = true
  for (let h = q[0]; h; h = q[0]) {
    const c = h.str[0] ?? ""
    const due = vars.GameTicks === ((ipcState.hiTicks << 16) + h.loTime) >>> 0 || untimed.has(c)
    if (!(due && (tmpflag || c === "#"))) break
    if (c === "N") tmpflag = false
    runCmd(h.str)
    q.shift()
  }
  const head = q[0]
  if (head && tmpflag && !hasGone() && vars.GameTicks >= (ipcState.hiTicks << 16) + head.loTime)
    desync(
      `queue error: ${head.str[0]} due ${(ipcState.hiTicks << 16) + head.loTime} at ${vars.GameTicks}`,
    )
  ipcState.isInLag = !head && tmpflag && !hasGone()
}

// uGears.pas:607 hiTicks wrap: the local side announces it with '#'
export function hiTicksStep(): void {
  if ((vars.GameTicks & 0xff_ff) !== 0xff_ff) return
  const ext = vars.CurrentTeam?.ExtDriven === true
  if (!ext) SendIPC("#")
  if (!ext || hasGone()) ipcState.hiTicks++
}

// uCommandHandlers.pas:407 remote 'N' vs own turn checksum
export function checkTurnChecksum(): void {
  if (!(hasGone() || vars.CheckSum === ipcState.lastTurnChecksum))
    desync(
      `turn checksum ${vars.CheckSum} != remote ${ipcState.lastTurnChecksum} at ${vars.GameTicks}`,
    )
}

export const writeChecksum = (): string => w32(vars.CheckSum)

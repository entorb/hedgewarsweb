// Replay oracle (scripts/replay_demo.mjs, engine replay test): plays a .hwd demo headless and returns
// one DIGEST line per turn (format: tmp/hwengine/README.txt, = patched hwengine WriteTurnDigest).
import { doPut, ParseCommand } from "../engine/commands.ts"
import { onEngineEvent } from "../engine/events.ts"
import { applyConfig, initEngine, startGame, tick } from "../engine/game.ts"
import { GenMap } from "../engine/land/genMap.ts"
import { randomStateDigest, SetRandomSeed } from "../engine/random.ts"
import { TGameState, TGameType } from "../engine/types.ts"
import { vars } from "../engine/variables.ts"
import { loadTheme } from "./land.ts"
import { loadPlacementSprites } from "./sprites.ts"

interface DemoCmd {
  str: string
  loTime: number
}
interface ReplayState {
  hiTicks: number
  turnEnd: boolean
}

// uIO.ParseIPCCommand: these are handled at load time (e = config), never queued
const processed = new Set(["!", "?", "e", "E", "W", "M", "o", "T", "V", "v", "I"])
// uIO.AddCmd: a pending '+' is overwritten by the next command, except these
const noOverwrite = new Set(["F", "G", "s", "h", "b"])

// [len][body] messages; timed input bodies end with a BE16 loTime
function parseDemo(buf: Uint8Array): { config: string[]; queue: DemoCmd[] } {
  const config: string[] = []
  const queue: DemoCmd[] = []
  for (let i = 0; i < buf.length; i += 1 + (buf[i] ?? 0)) {
    const s = String.fromCodePoint(...buf.subarray(i + 1, i + 1 + (buf[i] ?? 0)))
    const c = s[0] ?? ""
    if (processed.has(c)) {
      if (c === "e" || c === "T") config.push(s)
      continue
    }
    const cmd = {
      str: s.slice(0, -2),
      loTime: (s.charCodeAt(s.length - 2) << 8) | s.charCodeAt(s.length - 1),
    }
    if (queue.at(-1)?.str[0] === "+" && !noOverwrite.has(c)) queue[queue.length - 1] = cmd
    else queue.push(cmd)
  }
  return { config, queue }
}

const be32 = (s: string, at: number): number =>
  (s.charCodeAt(at) << 24) |
  (s.charCodeAt(at + 1) << 16) |
  (s.charCodeAt(at + 2) << 8) |
  s.charCodeAt(at + 3)

// uIO.NetGetNextCmd letter → handler. Skipped like Pascal (no sync state): '+' empty packet,
// 's'/'b' chat, 'P' remote cursor (view only). shortcut: 'F','G','f','g' (teamgone/teamback) are not
// ported and ignored, upgrade when the engine registers them.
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
const handlers: Record<string, (s: string, st: ReplayState) => void> = {
  "+": nop,
  s: nop,
  b: nop,
  P: nop,
  F: nop,
  G: nop,
  f: nop,
  g: nop,
  "#": (_s, st) => {
    st.hiTicks++
  },
  N: (_s, st) => {
    st.turnEnd = true
  },
  c: (s) => ParseCommand(`gencmd ${s.slice(1)}`, true),
  h: (s) => ParseCommand(`hogsay ${s.slice(1)}`, true),
  w: (s) => ParseCommand(`setweap ${s[1]}`, true),
  t: (s) => ParseCommand(`taunt ${s[1]}`, true),
  p: (s) => doPut(be32(s, 1), be32(s, 5)),
}
function runCmd(s: string, st: ReplayState): void {
  const c = s[0] ?? ""
  const code = s.charCodeAt(0)
  const simpleCmd = simple[c]
  const handler = handlers[c]
  if (simpleCmd) ParseCommand(simpleCmd, true)
  else if (handler) handler(s, st)
  else if (c >= "1" && c <= "5") ParseCommand(`timer ${c}`, true)
  else if (code >= 128) ParseCommand(`slot ${String.fromCodePoint(code - 79)}`, true)
  else throw new Error(`Unexpected protocol command: ${JSON.stringify(c)}`)
}

const untimed = new Set(["s", "h", "#", "b", "F", "G"])
// uIO.NetGetNextCmd; false when the queue is exhausted (isInLag → gsExit in demos)
function netGetNextCmd(queue: DemoCmd[], st: ReplayState): boolean {
  st.turnEnd = false
  for (let h = queue[0]; h; h = queue[0]) {
    const c = h.str[0] ?? ""
    const due = vars.GameTicks === ((st.hiTicks << 16) + h.loTime) >>> 0 || untimed.has(c)
    if (!due || (st.turnEnd && c !== "#")) break
    runCmd(h.str, st)
    queue.shift()
  }
  return !(queue.length === 0 && !st.turnEnd)
}

const fx = (f: { isNegative: boolean; Round: number; Frac: number }): string =>
  `${f.isNegative ? "-" : ""}${f.Round}.${f.Frac}`
function digestLine(): string {
  let n = 0
  for (let g = vars.GearsList; g; g = g.NextGear) n++
  const hogs: string[] = []
  for (const t of vars.TeamsArray.slice(0, vars.TeamsCount)) {
    for (let i = 0; i < t.HedgehogsNumber; i++) {
      const g = t.Hedgehogs[i]?.Gear
      hogs.push(g ? `${g.Health}/${fx(g.X)}/${fx(g.Y)}` : "-")
    }
  }
  return `DIGEST t=${vars.GameTicks} rnd=${randomStateDigest()} chk=${vars.CheckSum} gears=${n} hogs=${hogs.join(",")}`
}

// hwengine order: config (TD → gmtDemo, teams ExtDriven), then SetRandomSeed + GenMap (InitGame)
export function replayDemo(buf: Uint8Array): string[] {
  const { config, queue } = parseDemo(buf)
  initEngine()
  if (config.includes("TD")) vars.GameType = TGameType.gmtDemo
  applyConfig(config)
  for (const t of vars.TeamsArray.slice(0, vars.TeamsCount))
    t.ExtDriven = vars.GameType === TGameType.gmtDemo
  SetRandomSeed(vars.cSeed, true)
  GenMap(loadTheme(vars.Theme))
  loadPlacementSprites()
  startGame()
  const lines: string[] = []
  const off = onEngineEvent((e) => {
    if (e.type === "turnStart") lines.push(digestLine())
  })
  const st = { hiTicks: 0, turnEnd: false }
  while (vars.GameState === TGameState.gsGame && netGetNextCmd(queue, st)) tick()
  off()
  lines.push(`DIGEST end t=${vars.GameTicks}`)
  return lines
}

export const refDigestLines = (out: string): string[] =>
  out.split("\n").filter((l) => l.startsWith("DIGEST "))

const fields = (l: string): Record<string, string> =>
  Object.fromEntries(
    l
      .slice(7)
      .split(" ")
      .map((kv) => kv.split("=")),
  )
function hogName(i: number): string {
  let k = i
  for (const t of vars.TeamsArray.slice(0, vars.TeamsCount)) {
    if (k < t.HedgehogsNumber) return `${t.TeamName}/${t.Hedgehogs[k]?.Name}`
    k -= t.HedgehogsNumber
  }
  return `#${i}`
}
function lineDiff(a: string, b: string, i: number): string {
  const fa = fields(a)
  const fb = fields(b)
  const f = Object.keys(fb).find((k) => fa[k] !== fb[k]) ?? "?"
  let detail = ""
  if (f === "hogs") {
    const ha = (fa.hogs ?? "").split(",")
    const hb = (fb.hogs ?? "").split(",")
    const h = hb.findIndex((v, j) => v !== ha[j])
    detail = ` hog ${h} (${hogName(h)}): ts ${ha[h]} ref ${hb[h]}`
  }
  return `line ${i + 1} field ${f}${detail}\n ts:  ${a}\n ref: ${b}`
}

// first differing line → field (hog index for hogs=); null = identical. Call right after replayDemo (hog names).
export function compareDigests(ts: string[], ref: string[]): string | null {
  for (let i = 0; i < Math.max(ts.length, ref.length); i++) {
    const a = ts[i]
    const b = ref[i]
    if (a === b) continue
    if (!(a && b)) return `line ${i + 1}: missing in ${a ? "ref" : "ts"}\n ts:  ${a}\n ref: ${b}`
    return lineDiff(a, b, i)
  }
  return null
}

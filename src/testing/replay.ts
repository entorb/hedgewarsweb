// Replay oracle (scripts/replay_demo.mjs, engine replay test): plays a .hwd demo headless and returns
// one DIGEST line per turn (format: tmp/hwengine/README.txt, = patched hwengine WriteTurnDigest).
import { onEngineEvent } from "../engine/events.ts"
import { applyConfig, initEngine, netTick, startGame } from "../engine/game.ts"
import { ParseIPCCommand } from "../engine/ipc.ts"
import { GenMap } from "../engine/land/genMap.ts"
import { randomStateDigest, SetRandomSeed } from "../engine/random.ts"
import { TGameType } from "../engine/types.ts"
import { vars } from "../engine/variables.ts"
import { loadTheme } from "./land.ts"
import { loadPlacementSprites } from "./sprites.ts"

// [len][body] messages; config (e/T) is applied first, the rest goes through the engine IPC queue
function parseDemo(buf: Uint8Array): { config: string[]; msgs: string[] } {
  const config: string[] = []
  const msgs: string[] = []
  for (let i = 0; i < buf.length; i += 1 + (buf[i] ?? 0)) {
    const s = String.fromCodePoint(...buf.subarray(i + 1, i + 1 + (buf[i] ?? 0)))
    if (s.startsWith("e") || s.startsWith("T")) config.push(s)
    else msgs.push(s)
  }
  return { config, msgs }
}

const fx = (f: { isNegative: boolean; Round: number; Frac: number }): string =>
  `${f.isNegative ? "-" : ""}${f.Round}.${f.Frac}`
export function digestLine(): string {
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
  const { config, msgs } = parseDemo(buf)
  initEngine()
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
  for (const m of msgs) ParseIPCCommand(m)
  while (netTick()) {
    // isInLag in a demo = end of input (uGame.pas gmtDemo → gsExit)
  }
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

#!/usr/bin/env node
// Porting progress: every procedure/function in original/hedgewars/*.pas (implementation part) vs
// TS ref comments `// uX.pas:<line>` in src/engine. A ref counts for the nearest definition at or
// above its line. Usage: node scripts/port_progress.mjs [uGearsList ...] [--missing]
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import process from "node:process"

const PAS_DIR = "original/hedgewars"
const SRC_DIR = "src/engine"
const args = process.argv.slice(2)
const showMissing = args.includes("--missing")
const only = new Set(args.filter((a) => !a.startsWith("--")).map((a) => a.replace(/\.pas$/u, "")))

function pascalDefs(file) {
  const defs = []
  let impl = false
  readFileSync(join(PAS_DIR, file), "latin1")
    .split("\n")
    .forEach((raw, i) => {
      const line = raw.trim().toLowerCase()
      if (line === "implementation") impl = true
      if (!impl) return
      const kw = ["procedure ", "function "].find((k) => line.startsWith(k))
      // forward declaration: the implementation further down is the definition
      if (!kw || line.replaceAll(" ", "").endsWith(";forward;")) return
      const rest = raw.trim().slice(kw.length)
      const end = [...rest].findIndex((c) => c === "(" || c === ":" || c === ";" || c === " ")
      defs.push({ name: end < 0 ? rest : rest.slice(0, end), line: i + 1 })
    })
  return defs
}

// "// uX.pas:<line>" ref comments of one TS file → out[unit] lines
function fileRefs(path, out) {
  for (const raw of readFileSync(path, "utf8").split("\n")) {
    const at = raw.indexOf("// u")
    const colon = at < 0 ? -1 : raw.indexOf(".pas:", at)
    if (colon < 0) continue
    const unit = raw.slice(at + 3, colon)
    const line = Number.parseInt(raw.slice(colon + 5), 10)
    if (!(unit && Number.isFinite(line))) continue
    if (!out.has(unit)) out.set(unit, [])
    out.get(unit).push(line)
  }
}

function tsRefs(dir, out = new Map()) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) tsRefs(p, out)
    else if (e.name.endsWith(".ts") && !e.name.endsWith(".test.ts")) fileRefs(p, out)
  }
  return out
}

const refs = tsRefs(SRC_DIR)
let total = 0
let done = 0
const rows = []
for (const file of readdirSync(PAS_DIR)
  .filter((f) => f.endsWith(".pas"))
  .sort()) {
  const unit = file.slice(0, -4)
  if (only.size > 0 && !only.has(unit)) continue
  const defs = pascalDefs(file)
  if (defs.length === 0) continue
  const ported = new Set()
  for (const line of refs.get(unit) ?? []) {
    const def = defs.findLast((d) => d.line <= line)
    if (def) ported.add(def)
  }
  total += defs.length
  done += ported.size
  rows.push({ unit, n: ported.size, of: defs.length })
  if (showMissing) {
    const missing = defs.filter((d) => !ported.has(d)).map((d) => `${d.name}:${d.line}`)
    if (missing.length > 0) rows.push({ missing: `  missing: ${missing.join(" ")}` })
  }
}
for (const r of rows) {
  if (r.missing) process.stdout.write(`${r.missing}\n`)
  else if (r.n > 0 || only.size > 0 || showMissing) {
    process.stdout.write(`${r.unit.padEnd(28)} ${String(r.n).padStart(4)}/${r.of}\n`)
  }
}
const pct = total === 0 ? 0 : ((100 * done) / total).toFixed(1)
process.stdout.write(`total ${done}/${total} (${pct}%), units without refs hidden unless named\n`)

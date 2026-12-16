#!/usr/bin/env node
// Existence audit: every routine/const/type/enum member of original/hedgewars has a pendant in src/?
// (no args)  auto-match, write unclassified residue to tmp/parity/<kind>_<n>.tsv
// --merge    check tmp/parity/*.verdict.tsv and add them to scripts/parity_verdicts.tsv
// --report   counts + missing/unsure rows to tmp/parity/missing.tsv
import assert from "node:assert/strict"
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import process from "node:process"

const PAS_DIR = "original/hedgewars"
const OUT = "tmp/parity"
const VERDICTS = "scripts/parity_verdicts.tsv"
const CHUNK = 150

// whole units without a 1:1 pendant by design: no model looks at them
const NA_UNITS = {
  SDLh: "SDL C bindings; browser APIs / Phaser",
  PNGh: "libpng bindings; browser image loading",
  LuaPas: "liblua C bindings; Lua port is judged via uScript",
  uPhysFSLayer: "virtual file system; bundled assets + fetch",
  uVideoRec: "ffmpeg video recording",
  uIO: "TCP IPC with Qt frontend; direct calls (demos/saves: see Qt page playrecord)",
  uRender: "OpenGL renderer; Phaser",
  uTextures: "GL texture handling; Phaser",
  uMatrix: "GL matrix math; Phaser",
  uDebug: "native debug logging",
  adler32: "checksum for GL/lib internals",
  hwLibrary: "native library entry point",
  pas2cRedo: "pas2c transpiler support",
  pas2cSystem: "pas2c transpiler support",
}
const LUA_UNIT = "uScript"

const norm = (s) => s.toLowerCase().replaceAll("_", "")
const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  )

const byId = ([a], [b]) => Number(a > b) - Number(a < b)

// blank comments (keep newlines so line numbers survive); strings are matched first and kept.
// Hand scanner instead of one alternation regex: `[^x]*` in several branches backtracks
// quadratically on long unmatched runs.
function tokenKind(src, i) {
  const ch = src[i]
  if (ch === "'") return "'"
  if (ch === "{") return "{"
  if (ch === "(" && src[i + 1] === "*") return "(*"
  if (ch === "/" && src[i + 1] === "/") return "//"
  return ""
}

const TOKEN_CLOSE = { "'": "'", "{": "}", "(*": "*)", "//": "\n" }

// end index (exclusive) of the token at i, 0 = none (or unterminated)
function tokenEnd(src, i, kind) {
  if (kind === "") return 0
  const close = TOKEN_CLOSE[kind]
  const from = i + (kind === "(*" || kind === "//" ? 2 : 1)
  const at = src.indexOf(close, from)
  // an unterminated // comment runs to the end of the file; strings and block comments stay
  if (at < 0) return kind === "//" ? src.length : 0
  return at + (kind === "//" ? 0 : close.length)
}

function stripPascal(src) {
  let out = ""
  let last = 0
  let i = 0
  while (i < src.length) {
    const kind = tokenKind(src, i)
    const end = tokenEnd(src, i, kind)
    // no token here (or an unterminated one): the character stays
    if (end === 0) {
      i++
      continue
    }
    const tok = src.slice(i, end)
    out += src.slice(last, i) + (kind === "'" ? tok : tok.replace(/[^\n]/gu, " "))
    last = end
    i = end
  }
  return out + src.slice(last)
}

const SECTION = new Set([
  "const",
  "type",
  "var",
  "procedure",
  "function",
  "begin",
  "uses",
  "interface",
  "implementation",
  "resourcestring",
])

function routineName(text) {
  const m = /^(?:procedure|function)[ \t]+([\w.]+)/iu.exec(text)
  return m && !text.replaceAll(" ", "").toLowerCase().endsWith(";forward;") ? m[1] : null
}

function declName(section, text) {
  if (section === "const") return /^(\w+)[ \t]*(?:=|:[^=]*=)/u.exec(text)?.[1]
  if (section === "type") return /^(\w+)[ \t]*=/u.exec(text)?.[1]
  return null
}

function pascalSymbols(file) {
  const unit = file.replace(/\.(pas|inc)$/u, "")
  const code = stripPascal(readFileSync(join(PAS_DIR, file), "latin1"))
  const lines = code.split("\n")
  const out = []
  const add = (kind, name, line) =>
    out.push({ kind, name, unit, line, src: lines[line - 1].trim().slice(0, 90) })
  const state = { impl: false, section: "", depth: 0 }
  lines.forEach((raw, i) => {
    let text = raw.trim()
    const word = /^\w+/u.exec(text)?.[0].toLowerCase()
    if (word === "implementation") state.impl = true
    if (SECTION.has(word)) {
      state.section = word
      state.depth = 0
      const routine = state.impl && routineName(text)
      if (routine) add("routine", routine, i + 1)
      text = text.slice(word.length).trim()
    }
    const name = state.depth === 0 && declName(state.section, text)
    if (name) add(state.section, name, i + 1)
    state.depth += text.split("(").length - text.split(")").length
  })
  for (const m of code.matchAll(/\bT\w+[ \t]*=\s*\(([\w\s,]+)\)\s*;/gu)) {
    const start = code.slice(0, m.index).split("\n").length
    for (const member of m[1].split(",").map((s) => s.trim())) {
      const at = lines.findIndex((l, i) => i >= start - 1 && l.includes(member))
      if (member) add("enum", member, at + 1)
    }
  }
  return out
}

function allSymbols() {
  const seen = new Set()
  return readdirSync(PAS_DIR)
    .filter((f) => f.endsWith(".pas") || f.endsWith(".inc"))
    .sort()
    .flatMap(pascalSymbols)
    .filter((s) => {
      s.id = `${s.unit}.${s.name}`
      const dup = seen.has(s.id)
      seen.add(s.id)
      return !dup
    })
}

// identifiers (comments stripped) with first location, plus `uX.pas:<line>` ref comments
function scanSrc() {
  const ids = new Map()
  const refs = new Map()
  for (const file of walk("src").filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))) {
    if (file.startsWith("src/testing/")) continue
    const text = readFileSync(file, "utf8")
    for (const m of text.matchAll(/\b(u\w+)\.pas:(\d+)/gu)) {
      if (!refs.has(m[1])) refs.set(m[1], new Set())
      refs.get(m[1]).add(Number(m[2]))
    }
    const code = text.replace(/\/\*[\s\S]*?\*\/|(?<!:)\/\/[^\n]*/gu, (m) =>
      m.replace(/[^\n]/gu, " "),
    )
    code.split("\n").forEach((line, i) => {
      for (const [id] of line.matchAll(/[A-Za-z_]\w*/gu)) {
        if (!ids.has(norm(id))) ids.set(norm(id), { id, at: `${file}:${i + 1}` })
      }
    })
  }
  return { ids, refs }
}

// a ref belongs to the nearest routine at or above it; for other kinds only the exact line counts
function refPorted(symbols, refs) {
  const done = new Set()
  for (const [unit, lines] of refs) {
    const own = symbols.filter((s) => s.unit === unit)
    const routines = own.filter((s) => s.kind === "routine").sort((a, b) => a.line - b.line)
    for (const line of lines) {
      const hit = routines.findLast((s) => s.line <= line)
      if (hit) done.add(hit.id)
      for (const s of own) if (s.line === line) done.add(s.id)
    }
  }
  return done
}

const words = (name) =>
  name
    .split(/(?=[A-Z][a-z])|(?<=[a-z0-9])(?=[A-Z])|[_.]/u)
    .map((w) => w.toLowerCase())
    .filter((w) => w.length > 2)

function candidateFinder(ids) {
  const index = new Map()
  for (const entry of ids.values()) {
    for (const w of new Set(words(entry.id))) {
      if (!index.has(w)) index.set(w, [])
      index.get(w).push(entry)
    }
  }
  return (name) => {
    const score = new Map()
    for (const w of new Set(words(name))) {
      const found = index.get(w) ?? []
      for (const e of found) score.set(e, (score.get(e) ?? 0) + 1 / found.length)
    }
    return [...score]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([e]) => `${e.id}@${e.at}`)
  }
}

function autoStatus(s, { ids }, byRef) {
  if (NA_UNITS[s.unit]) return "na"
  if (s.unit === LUA_UNIT) return "lua"
  if (byRef.has(s.id)) return "ported"
  // short routine names (Init, Reset) collide by chance: require a ref
  const short = s.kind === "routine" && s.name.length <= 5
  return !short && ids.has(norm(s.name.split(".").at(-1))) ? "ported" : "open"
}

function classify() {
  const symbols = allSymbols()
  const src = scanSrc()
  const byRef = refPorted(symbols, src.refs)
  for (const s of symbols) s.auto = autoStatus(s, src, byRef)
  return { symbols, src }
}

function readTsv(path) {
  if (!existsSync(path)) return []
  return readFileSync(path, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => l.split("\t"))
}

const loadVerdicts = () => new Map(readTsv(VERDICTS).map(([id, v, ev]) => [id, { v, ev }]))

// "src/file.ts:12 identifier": the cited line (±3) must hold the identifier
function evidenceOk(evidence = "") {
  const [at, ident] = evidence.trim().split(" ")
  const [file, line] = (at ?? "").split(":")
  if (!(ident && file.startsWith("src/") && existsSync(file))) return false
  const near = readFileSync(file, "utf8")
    .split("\n")
    .slice(Math.max(0, Number(line) - 4), Number(line) + 3)
  return near.some((l) => l.includes(ident))
}

function checkVerdict(v, evidence) {
  if (v === "ported") return evidenceOk(evidence) ? v : "unsure"
  if (v === "na") return evidence ? v : "unsure"
  return v === "missing" ? v : "unsure"
}

function emit() {
  const { symbols, src } = classify()
  const known = loadVerdicts()
  const find = candidateFinder(src.ids)
  mkdirSync(OUT, { recursive: true })
  // only our chunk files: qt.md and other notes in OUT survive a rerun
  for (const f of readdirSync(OUT).filter((n) => n.endsWith(".tsv"))) rmSync(join(OUT, f))
  for (const kind of ["routine", "const", "type", "enum"]) {
    const open = symbols.filter((s) => s.kind === kind && s.auto === "open" && !known.has(s.id))
    for (let i = 0; i * CHUNK < open.length; i++) {
      const rows = open
        .slice(i * CHUNK, (i + 1) * CHUNK)
        .map((s) => [s.id, `${s.line}`, s.src, find(s.name).join(" ")].join("\t"))
      writeFileSync(join(OUT, `${kind}_${i + 1}.tsv`), `${rows.join("\n")}\n`)
    }
    process.stdout.write(`${kind}: ${open.length} open\n`)
  }
}

function merge() {
  const known = loadVerdicts()
  for (const file of readdirSync(OUT).filter((f) => f.endsWith(".verdict.tsv"))) {
    const input = readTsv(join(OUT, file.replace(".verdict", "")))
    const given = new Map(readTsv(join(OUT, file)).map(([id, v, ev]) => [id, { v, ev }]))
    let rejected = 0
    for (const [id] of input) {
      const got = given.get(id) ?? { v: "unsure", ev: "no verdict returned" }
      const v = checkVerdict(got.v, got.ev)
      if (v !== got.v) rejected++
      known.set(id, { v, ev: got.ev ?? "" })
    }
    process.stdout.write(`${file}: ${input.length} rows, ${rejected} rejected\n`)
  }
  const rows = [...known].sort(byId).map(([id, { v, ev }]) => `${id}\t${v}\t${ev}`)
  writeFileSync(VERDICTS, `${rows.join("\n")}\n`)
}

function report() {
  const { symbols } = classify()
  const known = loadVerdicts()
  const counts = {}
  const rows = []
  for (const s of symbols) {
    const verdict = s.auto === "open" ? (known.get(s.id)?.v ?? "open") : s.auto
    counts[s.kind] ??= {}
    counts[s.kind][verdict] = (counts[s.kind][verdict] ?? 0) + 1
    if (["missing", "unsure", "open"].includes(verdict)) {
      const note = known.get(s.id)?.ev ?? ""
      rows.push([s.id, s.kind, s.line, verdict, note].join("\t"))
    }
  }
  writeFileSync(join(OUT, "missing.tsv"), `${rows.join("\n")}\n`)
  const lua = symbols.filter((s) => s.unit === LUA_UNIT).length
  process.stdout.write(`${JSON.stringify(counts)}\nuScript symbols: ${lua}\n`)
}

function selfCheck() {
  const { symbols } = classify()
  const status = (id) => symbols.find((s) => s.id === id)?.auto
  assert.equal(status("uGearsList.AddGear"), "ported")
  assert.equal(status("uScript.ScriptLoad"), "lua")
  assert.ok(symbols.some((s) => s.kind === "enum" && s.name === "amBazooka"))
  assert.equal(checkVerdict("ported", "src/engine/nope.ts:1 AddGear"), "unsure")
}

selfCheck()
if (process.argv.includes("--merge")) merge()
else if (process.argv.includes("--report")) report()
else emit()

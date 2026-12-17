#!/usr/bin/env node
// Replay oracle: plays a .hwd demo in the TS engine (headless) and in the reference hwengine
// (scripts/golden_build.sh hwengine-run), prints the first differing per-turn DIGEST line.
// Usage: node scripts/replay_demo.mjs <demo.hwd> [--ref <saved hwengine stdout>] [--ts-only] [--out <ts lines file>]
// Line format: tmp/hwengine/README.txt (uGears stNTurn, after AfterSwitchHedgehog).
import { execFileSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import process from "node:process"
import { parseArgs } from "node:util"
import { compareDigests, refDigestLines, replayDemo } from "../src/testing/replay.ts"

const root = join(import.meta.dirname, "..")
const { values, positionals } = parseArgs({
  options: { ref: { type: "string" }, "ts-only": { type: "boolean" }, out: { type: "string" } },
  allowPositionals: true,
})
const demo = positionals[0]
if (!demo)
  throw new Error("usage: replay_demo.mjs <demo.hwd> [--ref file] [--ts-only] [--out file]")

const tsLines = replayDemo(readFileSync(demo)) // NOSONAR
if (values.out) writeFileSync(values.out, `${tsLines.join("\n")}\n`) // NOSONAR
if (values["ts-only"]) {
  console.log(tsLines.join("\n"))
  process.exit(0)
}
const refOut = values.ref
  ? readFileSync(values.ref, "utf8") // NOSONAR
  : execFileSync(join(root, "scripts/golden_build.sh"), ["hwengine-run", demo] /* NOSONAR */, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 1 << 28,
    })
const diff = compareDigests(tsLines, refDigestLines(refOut))
console.log(diff ? `DIVERGED ${diff}` : `MATCH ${tsLines.length} lines (${tsLines.at(-1)})`)
process.exit(diff ? 1 : 0)

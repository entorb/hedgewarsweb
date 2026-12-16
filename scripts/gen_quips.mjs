// assets/Data/Locale/{en,de}.txt = the original's file + extra event quips (section 02) found in
// other languages' locale files. Input tmp/quips/keep.tsv (reviewed): NN<TAB>source<TAB>EN<TAB>DE,
// DE "-" = German already has it. New lines go after the last line of their 02:NN block.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { readOriginal, root } from "./lib.mjs"

const rows = readFileSync(join(root, "tmp/quips/keep.tsv"), "utf8")
  .split("\n")
  .filter(Boolean)
  .map((l) => l.split("\t"))

function build(lang, column) {
  const lines = readOriginal(`share/hedgewars/Data/Locale/${lang}.txt`).split("\n")
  const have = new Set(lines)
  const add = new Map()
  for (const r of rows) {
    const text = r[column]?.trim()
    const line = `02:${r[0]}=${text}`
    if (!text || text === "-" || have.has(line)) continue
    have.add(line)
    add.set(r[0], [...(add.get(r[0]) ?? []), line])
  }
  let count = 0
  for (const [id, extra] of add) {
    const last = lines.findLastIndex((l) => l.startsWith(`02:${id}=`))
    if (last < 0) throw new Error(`${lang}: no 02:${id} block`)
    lines.splice(last + 1, 0, ...extra)
    count += extra.length
  }
  const head = `; hedgewarsweb: ${count} event quips added, ideas from the other languages' Locale files (GPLv2)`
  mkdirSync(join(root, "assets/Data/Locale"), { recursive: true })
  writeFileSync(join(root, "assets/Data/Locale", `${lang}.txt`), `${head}\n${lines.join("\n")}`)
  console.log(`${lang}: +${count}`)
}

build("en", 2)
build("de", 3)

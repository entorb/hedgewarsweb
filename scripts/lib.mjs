// Shared helpers for scripts/gen_*.mjs
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import process from "node:process"
import { fileURLToPath } from "node:url"

export const root = join(dirname(fileURLToPath(import.meta.url)), "..")

// reads a file below original/, exits with a hint if the source release is missing
export const readOriginal = (rel) => {
  const file = join(root, "original", rel)
  if (!existsSync(file)) {
    console.error("original/ missing, see README")
    process.exit(1)
  }
  return readFileSync(file, "utf8")
}

// format a temp copy first: the target is only replaced once biome accepts the output
export const writeFormatted = (target, text) => {
  if (!target.endsWith(".ts")) throw new Error(`writeFormatted: ${target} is not a .ts file`)
  const tmp = `${target.slice(0, -3)}.gen-tmp.ts`
  writeFileSync(tmp, text)
  try {
    execFileSync(join(root, "node_modules/.bin/biome"), ["check", "--write", tmp], {
      cwd: root,
      stdio: "inherit",
    })
    renameSync(tmp, target)
  } catch (err) {
    rmSync(tmp, { force: true })
    console.error(`biome rejected generated ${target}, kept the old file`)
    throw err
  }
}

// strip Pascal comments and directives: { }, (* *), //
export function stripComments(src) {
  const pairs = [
    ["{", "}"],
    ["(*", "*)"],
    ["//", "\n"],
  ]
  let res = ""
  let i = 0
  while (i < src.length) {
    const at = i
    const p = pairs.find(([open]) => src.startsWith(open, at))
    if (p === undefined) {
      res += src[i++]
      continue
    }
    const end = src.indexOf(p[1], i + p[0].length)
    const closeLen = p[1] === "\n" ? 0 : p[1].length // keep the newline
    i = end < 0 ? src.length : end + closeLen
  }
  return res
}

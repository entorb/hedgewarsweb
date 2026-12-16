// Generator, not a test: GEN_MAP_EXAMPLES=sheet|final pnpm exec vitest run src/ui/__tests__/mapExamples.gen.test.ts
// sheet = tmp/mapex/<kind>_<seed>.png candidates, final = public/map-examples/<kind>.png (PICK below).
import { mkdirSync, writeFileSync } from "node:fs"
import process from "node:process"
import { deflateSync } from "node:zlib"
import { describe, expect, it } from "vitest"
import type { MapSettings } from "../../data/gameConfig.ts"
import { TMapGen } from "../../engine/types.ts"
import { genPreview, PREVIEW_H, PREVIEW_W } from "../setup/mapPreview.ts"

const mode = process.env.GEN_MAP_EXAMPLES
const kinds = [
  ["random", TMapGen.mgRandom],
  ["maze", TMapGen.mgMaze],
  ["perlin", TMapGen.mgPerlin],
  ["forts", TMapGen.mgForts],
] as const
const PICK: Record<string, string> = { random: "7", maze: "1", perlin: "7", forts: "1" }

const crc = (b: Buffer): number => {
  let c = ~0
  for (const x of b) {
    c ^= x
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xed_b8_83_20 : c >>> 1
  }
  return ~c >>> 0
}
const chunk = (type: string, body: Buffer): Buffer => {
  const head = Buffer.alloc(4)
  head.writeUInt32BE(body.length)
  const tail = Buffer.alloc(4)
  tail.writeUInt32BE(crc(Buffer.concat([Buffer.from(type), body])))
  return Buffer.concat([head, Buffer.from(type), body, tail])
}
// RGBA like the setup preview: menu yellow land over transparent
function png(alpha: Uint8Array): Buffer {
  const raw = Buffer.alloc((PREVIEW_W * 4 + 1) * PREVIEW_H)
  for (let y = 0; y < PREVIEW_H; y++) {
    const o = y * (PREVIEW_W * 4 + 1)
    for (let x = 0; x < PREVIEW_W; x++) {
      raw.set([0xff, 0xcc, 0x00, alpha[y * PREVIEW_W + x] ?? 0], o + 1 + x * 4)
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(PREVIEW_W)
  ihdr.writeUInt32BE(PREVIEW_H, 4)
  ihdr.set([8, 6, 0, 0, 0], 8)
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ])
}
const settings = (mapgen: TMapGen, seed: string): MapSettings =>
  ({ seed, mapgen, templateFilter: 0, featureSize: 12, mazeSize: 1 }) as MapSettings

describe.skipIf(!mode)("map examples", () => {
  it("writes PNGs", async () => {
    const dir = mode === "final" ? "public/map-examples" : "tmp/mapex"
    mkdirSync(dir, { recursive: true })
    for (const [name, gen] of kinds) {
      const seeds =
        mode === "final" ? [PICK[name] ?? "1"] : Array.from({ length: 12 }, (_, i) => String(i + 1))
      for (const seed of seeds) {
        const file = mode === "final" ? `${dir}/${name}.png` : `${dir}/${name}_${seed}.png`
        writeFileSync(file, png(await genPreview(settings(gen, seed))))
      }
    }
    expect(mode).toBeTruthy()
  }, 120_000)
})

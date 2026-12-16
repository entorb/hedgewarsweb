import { readFileSync } from "node:fs"
import { expect, it } from "vitest"
import { decodeOgg } from "../oggFallback.ts"

it("decodes original Ogg Vorbis sounds, one after another", async () => {
  const file = (n: string) =>
    new Uint8Array(readFileSync(`original/share/hedgewars/Data/Sounds/${n}`))
  const [a, b] = await Promise.all([decodeOgg(file("1C.ogg")), decodeOgg(file("2D.ogg"))])
  for (const r of [a, b]) {
    expect(r.errors).toHaveLength(0)
    expect(r.samplesDecoded).toBeGreaterThan(1000)
    expect(r.channelData[0]).toHaveLength(r.samplesDecoded)
  }
})

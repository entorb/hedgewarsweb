import { describe, expect, it } from "vitest"
import { compareDigests, replayDemo } from "../../testing/replay.ts"
import demos from "./fixtures/demos/demos.json" with { type: "json" }

// Replay oracle: demos from tmp/hwengine/corpus.mjs (messages without the length byte) and the
// reference hwengine DIGEST lines (scripts/golden_build.sh hwengine-run, format tmp/hwengine/README.txt).
const toBuf = (msgs: string[]): Uint8Array =>
  Uint8Array.from(msgs.flatMap((s) => [s.length, ...Array.from(s, (c) => c.charCodeAt(0))]))
const replay = (name: keyof typeof demos): string | null => {
  const { demo, ref } = demos[name]
  return compareDigests(replayDemo(toBuf(demo)), ref)
}

describe("demo replay matches hwengine 1.0.3 per turn", () => {
  for (const name of ["r1", "w_mines", "m_maze", "f_lowgrav_vamp"] as const) {
    it(name, () => {
      expect(replay(name)).toBeNull()
    }, 30_000)
  }
  // known desync: cluster bomb turn ends 516 ticks early in TS (line 3 field t)
  it.fails("w_grenade", () => {
    expect(replay("w_grenade")).toBeNull()
  }, 30_000)
})

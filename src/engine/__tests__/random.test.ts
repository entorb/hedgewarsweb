import { describe, expect, it } from "vitest"
import { AddRandomness, GetRandom, GetRandomf, SetRandomSeed } from "../random.ts"

const seq = (seed: string, drop = false, len = 8): number[] => {
  SetRandomSeed(seed, drop)
  return Array.from({ length: len }, () => GetRandom(1_000_000))
}

describe("uRandom", () => {
  it("is deterministic per seed", () => {
    expect(seq("{abc}")).toEqual(seq("{abc}"))
    expect(seq("{abc}")).not.toEqual(seq("{abd}"))
  })

  it("uses only the first 54 seed bytes", () => {
    const base = "x".repeat(54)
    expect(seq(`${base}A`)).toEqual(seq(`${base}B`))
  })

  it("drops the part after | when asked", () => {
    expect(seq("seed|one", true)).toEqual(seq("seed|two", true))
    expect(seq("seed|one", false)).not.toEqual(seq("seed|two", false))
  })

  it("AddRandomness changes the stream", () => {
    SetRandomSeed("s", false)
    AddRandomness(12_345)
    const a = GetRandom(1 << 30)
    expect(a).not.toBe(seq("s", false, 1)[0])
  })

  it("GetRandomf is in [0, 0.5)", () => {
    SetRandomSeed("f", false)
    for (let i = 0; i < 1000; i++) {
      const f = GetRandomf()
      expect(f.Round).toBe(0)
      expect(f.Frac).toBeLessThan(0x80_00_00_00)
    }
  })

  // regression snapshot of the ported generator (no reference engine yet, see DONE.md §9)
  it("matches snapshot", () => {
    expect(seq("{5b6bd2a2-2d41-4b48-a8e3-0a2a31e2a2f4}")).toMatchSnapshot()
  })
})

import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { int2hwFloat } from "../fixed.ts"
import { AddRandomness, GetRandom, GetRandomf, rndSign, SetRandomSeed } from "../random.ts"

const golden = JSON.parse(
  readFileSync(new URL("fixtures/golden.json", import.meta.url), "utf8"),
) as { random: (string | number)[][] }

const mods = [1_000_000, 2, 7, 360, 2_147_483_647, 4_294_967_295, 1, 100]

// mirror of randomCase in tmp/golden/golden.pas
function randomCase(seed: string, drop: boolean): number[] {
  SetRandomSeed(seed, drop)
  const out = Array.from({ length: 16 }, (_, i) => GetRandom(mods[i & 7] as number))
  AddRandomness(12_345)
  for (let i = 0; i < 4; i++) out.push(GetRandom(1 << 30))
  for (let i = 0; i < 3; i++) {
    const f = GetRandomf()
    out.push(Number(f.isNegative), f.Round, f.Frac)
  }
  for (let i = 0; i < 3; i++) out.push(Number(rndSign(int2hwFloat(1)).isNegative))
  return out
}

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

  // golden values from the original uRandom.pas (scripts/golden_build.sh, randomCase in golden.pas)
  it.each(golden.random.map((c) => [c[0], c[1], c]))(
    "matches Pascal for %j drop=%i",
    (seed, drop, c) => {
      expect(randomCase(seed as string, drop === 1)).toEqual(c.slice(2))
    },
  )
})

import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import {
  AngleCos,
  AngleSin,
  Distance,
  DistanceI,
  hw,
  hwAdd,
  hwDiv,
  hwDivI,
  hwEq,
  type hwFloat,
  hwGt,
  hwLt,
  hwMul,
  hwMulI,
  hwRound,
  hwSign,
  hwSqr,
  hwSqrt,
  hwSqrt1,
  hwSub,
  int2hwFloat,
  SignAs,
  vector2Angle,
} from "../fixed.ts"

// golden values from the original uFloat.pas (scripts/golden_build.sh → tmp/golden/golden.pas)
const golden = JSON.parse(
  readFileSync(new URL("fixtures/golden.json", import.meta.url), "utf8"),
) as Record<string, number[]>

// a case layout: "f" = hwFloat as 3 numbers (isNegative, Round, Frac), "i" = one integer
type Field = "f" | "i"
type Val = hwFloat | number

// hwFloat from the 3 numbers (isNegative, Round, Frac) at flat[p]
const hwAt = (flat: number[], p: number): hwFloat =>
  hw(flat[p] === 1, flat[p + 1] as number, flat[p + 2] as number)

function cases(name: string, layout: Field[]): Val[][] {
  const flat = golden[name] as number[]
  const out: Val[][] = []
  let p = 0
  while (p < flat.length) {
    const c: Val[] = []
    for (const k of layout) {
      c.push(k === "i" ? (flat[p] as number) : hwAt(flat, p))
      p += k === "i" ? 1 : 3
    }
    out.push(c)
  }
  return out
}

const F = (v: Val | undefined): hwFloat => v as hwFloat
const I = (v: Val | undefined): number => v as number
const ff: Field[] = ["f", "f"]

// each op: input layout, then actual results computed from the inputs vs. the golden tail
const ops: Record<string, { layout: Field[]; run: (c: Val[]) => Val[] }> = {
  add: { layout: [...ff, "f"], run: (c) => [hwAdd(F(c[0]), F(c[1]))] },
  sub: { layout: [...ff, "f"], run: (c) => [hwSub(F(c[0]), F(c[1]))] },
  mul: { layout: [...ff, "f"], run: (c) => [hwMul(F(c[0]), F(c[1]))] },
  div: { layout: [...ff, "f"], run: (c) => [hwDiv(F(c[0]), F(c[1]))] },
  cmp: {
    layout: [...ff, "i", "i", "i"],
    run: (c) =>
      [hwLt(F(c[0]), F(c[1])), hwGt(F(c[0]), F(c[1])), hwEq(F(c[0]), F(c[1]))].map(Number),
  },
  mulI: { layout: ["f", "i", "f"], run: (c) => [hwMulI(F(c[0]), I(c[1]))] },
  divI: { layout: ["f", "i", "f"], run: (c) => [hwDivI(F(c[0]), I(c[1]))] },
  int2hwFloat: { layout: ["i", "f"], run: (c) => [int2hwFloat(I(c[0]))] },
  distanceI: { layout: ["i", "i", "f"], run: (c) => [DistanceI(I(c[0]), I(c[1]))] },
  round: { layout: ["f", "i"], run: (c) => [hwRound(F(c[0]))] },
  sqr: { layout: ["f", "f"], run: (c) => [hwSqr(F(c[0]))] },
  sqrt1: { layout: ["f", "f"], run: (c) => [hwSqrt1(F(c[0]))] },
  sqrt: { layout: ["f", "f"], run: (c) => [hwSqrt(F(c[0]))] },
  distance: { layout: [...ff, "f"], run: (c) => [Distance(F(c[0]), F(c[1]))] },
  signAs: {
    layout: [...ff, "f", "i"],
    run: (c) => [SignAs(F(c[0]), F(c[1])), hwSign(F(c[1]))],
  },
  vector2Angle: { layout: [...ff, "i"], run: (c) => [vector2Angle(F(c[0]), F(c[1]))] },
  angleSinCos: {
    layout: ["i", "f", "f"],
    run: (c) => [AngleSin(I(c[0])), AngleCos(I(c[0]))],
  },
}

// Pascal `QWordValue div abs(z2)` mixes QWord and LongInt: FPC evaluates it as Int64, so a
// dividend with Round >= 2^31 divides as negative (TS hwDivI divides unsigned). Not hit in play.
const int64Div = (name: string, c: Val[]): boolean => name === "divI" && F(c[0]).Round >= 2 ** 31

// [inputs, outputs] per case: TS results vs. Pascal
function compare(name: string, quirk: boolean): { got: Val[][][]; want: Val[][][] } {
  const { layout, run } = ops[name] as (typeof ops)[string]
  const all = cases(name, layout).filter((c) => int64Div(name, c) === quirk)
  const pairs = all.map((c) => {
    const r = run(c)
    const inputs = c.slice(0, -r.length)
    return { got: [inputs, r], want: [inputs, c.slice(-r.length)] }
  })
  return { got: pairs.map((x) => x.got), want: pairs.map((x) => x.want) }
}

describe("uFloat golden (Pascal)", () => {
  it.each(Object.keys(ops))("%s", (name) => {
    const { got, want } = compare(name, false)
    expect(got.length).toBeGreaterThan(0)
    expect(got).toEqual(want)
  })
  // known mismatch, core fix pending (see int64Div)
  it.fails("divI with Round >= 2^31 (FPC Int64 div)", () => {
    const { got, want } = compare("divI", true)
    expect(got.length).toBeGreaterThan(0)
    expect(got).toEqual(want)
  })
})

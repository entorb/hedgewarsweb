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
  type hwFloat,
  hwGt,
  hwLt,
  hwMul,
  hwMulI,
  hwRound,
  hwSqr,
  hwSqrt,
  hwSqrt1,
  hwSub,
  int2hwFloat,
  vector2Angle,
} from "../fixed.ts"
import { _0_5, _1, _1_2, _1div3, hwPi } from "../fixedConsts.ts"

// BigInt oracle: literal transcription of uFloat.pas operators on QWord (mod 2^64)
const M = (1n << 64n) - 1n
type O = { n: boolean; q: bigint }
const toO = (z: hwFloat): O => ({ n: z.isNegative, q: (BigInt(z.Round) << 32n) | BigInt(z.Frac) })
const fromO = (o: O): hwFloat =>
  hw(o.n, Number((o.q >> 32n) & 0xffffffffn), Number(o.q & 0xffffffffn))
const R = (q: bigint): bigint => q >> 32n
const F = (q: bigint): bigint => q & 0xffffffffn

const oAdd = (a: O, b: O): O => {
  if (a.n === b.n) return { n: a.n, q: (a.q + b.q) & M }
  return a.q > b.q ? { n: a.n, q: a.q - b.q } : { n: b.n, q: b.q - a.q }
}
const oSub = (a: O, b: O): O => {
  if (a.n !== b.n) return { n: a.n, q: (a.q + b.q) & M }
  return a.q > b.q ? { n: a.n, q: a.q - b.q } : { n: !b.n, q: b.q - a.q }
}
const oMul = (a: O, b: O): O => {
  let q = (R(a.q) * F(b.q) + F(a.q) * R(b.q) + ((F(a.q) * F(b.q)) >> 32n)) & M
  const round = (R(q) + R(a.q) * R(b.q)) & 0xffffffffn
  q = (round << 32n) | F(q)
  return { n: a.n !== b.n, q }
}
const oDiv = (a: O, b0: O): O => {
  let b = b0.q
  const round = (a.q / b) & 0xffffffffn
  let t = (a.q - ((b * round) & M)) & M
  let q = round << 32n
  if (t !== 0n) {
    const top = 0xff00000000000000n
    while ((t & top) === 0n && (b & top) === 0n) {
      t = (t << 8n) & M
      b = (b << 8n) & M
    }
    if (R(b) > 0n) q = (q + t / R(b)) & M
  }
  return { n: a.n !== b0.n, q }
}
const oSqr = (a: O): O => {
  const r = R(a.q)
  const f = F(a.q)
  return { n: false, q: ((((r * r) << 32n) & M) + ((r * f * 2n) & M) + ((f * f) >> 32n)) & M }
}

// deterministic xorshift for test inputs, biased to interesting magnitudes
let s = 0x1_23_45_67
const rnd32 = (): number => {
  s ^= s << 13
  s ^= s >>> 17
  s ^= s << 5
  return s >>> 0
}
const pick = (): number => {
  const k = rnd32() & 7
  if (k === 0) return 0
  if (k === 1) return 0xff_ff_ff_ff
  if (k < 5) return rnd32() & 0xff_ff
  return rnd32()
}
const rndF = (): hwFloat =>
  hw((rnd32() & 1) === 1, (pick() & (rnd32() & 1 ? 0xff : 0xff_ff_ff_ff)) >>> 0, pick())

const N = 20_000
const same = (a: hwFloat, b: hwFloat): boolean =>
  a.isNegative === b.isNegative && a.Round === b.Round && a.Frac === b.Frac

// true when hwLt/hwGt disagree with the oracle
function compareMismatch(
  a: hwFloat,
  b: hwFloat,
  oa: ReturnType<typeof toO>,
  ob: ReturnType<typeof toO>,
): boolean {
  const va = oa.n ? -oa.q : oa.q
  const vb = ob.n ? -ob.q : ob.q
  if (oa.q === 0n && ob.q === 0n) return false
  return (
    hwLt(a, b) !== (va < vb || (va === vb && oa.n && !ob.n)) ||
    hwGt(a, b) !== (va > vb || (va === vb && !oa.n && ob.n))
  )
}

describe("fixed vs BigInt oracle", () => {
  it("add, sub, mul, sqr, compare", () => {
    for (let i = 0; i < N; i++) {
      const a = rndF()
      const b = rndF()
      const oa = toO(a)
      const ob = toO(b)
      expect(same(hwAdd(a, b), fromO(oAdd(oa, ob)))).toBe(true)
      expect(same(hwSub(a, b), fromO(oSub(oa, ob)))).toBe(true)
      expect(same(hwMul(a, b), fromO(oMul(oa, ob)))).toBe(true)
      expect(same(hwSqr(a), fromO(oSqr(oa)))).toBe(true)
      expect(compareMismatch(a, b, oa, ob)).toBe(false)
    }
  })

  it("div, divI, mulI", () => {
    for (let i = 0; i < N; i++) {
      const a = rndF()
      const b = rndF()
      const zero = b.Round === 0 && b.Frac === 0
      expect(zero || same(hwDiv(a, b), fromO(oDiv(toO(a), toO(b))))).toBe(true)
      const m = (rnd32() & 1 ? rnd32() & 0xff_ff : rnd32()) | 0
      const qa = toO(a).q
      const absM = BigInt(Math.abs(m))
      const neg = a.isNegative !== m < 0
      expect(same(hwMulI(a, m), fromO({ n: neg, q: (qa * absM) & M }))).toBe(true)
      expect(m === 0 || same(hwDivI(a, m), fromO({ n: neg, q: qa / absM }))).toBe(true)
    }
  })

  it("hwSqrt is isqrt(q) shl 16", () => {
    const isqrt = (v: bigint): bigint => {
      let x = BigInt(Math.floor(Math.sqrt(Number(v))))
      while (x * x > v) x--
      while ((x + 1n) * (x + 1n) <= v) x++
      return x
    }
    for (let i = 0; i < 2000; i++) {
      const a = rndF()
      expect(same(hwSqrt(a), fromO({ n: false, q: (isqrt(toO(a).q) << 16n) & M }))).toBe(true)
    }
  })
})

describe("fixed values", () => {
  it("hwRound truncates toward zero", () => {
    expect(hwRound(hwAdd(_1, _0_5))).toBe(1)
    expect(hwRound(hw(true, 0, 0x80_00_00_00))).toBe(0)
    expect(hwRound(hw(true, 3, 1))).toBe(-3)
    expect(hwRound(hw(false, 0x80_00_00_05, 0))).toBe(5)
    expect(hwRound(int2hwFloat(-7))).toBe(-7)
  })

  it("constants", () => {
    expect(hwRound(hwMulI(hwPi, 1000))).toBe(3141)
    expect(_1_2.Frac).toBe(858_993_460)
    expect(hwRound(hwMulI(_1div3, 3000))).toBe(1000) // _1div3 is rounded up
  })

  it("sqrt and distance", () => {
    expect(hwSqrt(int2hwFloat(16))).toEqual(hw(false, 4, 0))
    expect(hwSqrt1(int2hwFloat(16))).toEqual(hw(false, 4, 0))
    expect(DistanceI(3, 4)).toEqual(hw(false, 5, 0))
    expect(Distance(int2hwFloat(-6), int2hwFloat(8))).toEqual(hw(false, 10, 0))
    expect(Distance(hw(false, 0, 3), hw(true, 0, 0x1_00))).toEqual(hw(false, 0, 0x1_03))
  })

  it("sin, cos, vector2Angle", () => {
    expect(AngleSin(1024)).toEqual(_1)
    expect(AngleCos(0)).toEqual(_1)
    expect(AngleCos(2048).isNegative).toBe(true)
    expect(AngleSin(0)).toEqual(hw(false, 0, 0))
    expect(vector2Angle(_1, hw(false, 0, 0))).toBe(0)
    expect(vector2Angle(int2hwFloat(0), int2hwFloat(5))).toBe(1023) // binary search never reaches 1024
    expect(vector2Angle(int2hwFloat(-5), int2hwFloat(0))).toBe(2048)
    expect(vector2Angle(int2hwFloat(3), int2hwFloat(-3))).toBe(-512)
  })
})

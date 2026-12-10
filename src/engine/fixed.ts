// Port of uFloat.pas: hwFloat = sign + 64-bit unsigned 32.32 fixed point (Round:Frac), bit-exact.
// QWord math is done on two uint32 halves; 32x32 products via 16-bit limbs (exact in doubles).
import { SinTable } from "./sinTable.ts"

export interface hwFloat /* NOSONAR */ {
  readonly isNegative: boolean
  readonly Round: number // uint32, integer part (high QWord half)
  readonly Frac: number // uint32, fraction (low QWord half)
}

const TWO32 = 4_294_967_296

export const hw = (isNegative: boolean, Round: number, Frac: number): hwFloat => ({
  isNegative,
  Round,
  Frac,
})

const ONE = hw(false, 1, 0)

// scratch results of the 64-bit helpers (avoid allocating tuples in hot paths)
let rHi = 0
let rLo = 0

// rHi:rLo = a * b (uint32 x uint32 -> uint64)
function mul32(a: number, b: number): void {
  const a0 = a & 0xff_ff
  const a1 = a >>> 16
  const b0 = b & 0xff_ff
  const b1 = b >>> 16
  const mid = a0 * b1 + a1 * b0
  const lo = a0 * b0 + (mid % 65_536) * 65_536
  rLo = lo >>> 0
  rHi = (a1 * b1 + Math.floor(mid / 65_536) + Math.floor(lo / TWO32)) >>> 0
}

// rHi:rLo = (aHi:aLo + bHi:bLo) mod 2^64
function add64(aHi: number, aLo: number, bHi: number, bLo: number): void {
  const lo = aLo + bLo
  rLo = lo >>> 0
  rHi = (aHi + bHi + (lo >= TWO32 ? 1 : 0)) >>> 0
}

// rHi:rLo = (aHi:aLo - bHi:bLo) mod 2^64
function sub64(aHi: number, aLo: number, bHi: number, bLo: number): void {
  const lo = aLo - bLo
  rLo = lo >>> 0
  rHi = (aHi - bHi - (lo < 0 ? 1 : 0)) >>> 0
}

const gt64 = (aHi: number, aLo: number, bHi: number, bLo: number): boolean =>
  aHi === bHi ? aLo > bLo : aHi > bHi

// rHi:rLo = aHi:aLo div d (d uint32 > 0), returns remainder. Each partial division is exact in doubles.
function divU32(aHi: number, aLo: number, d: number): number {
  if (d === 0) throw new RangeError("hwFloat division by zero")
  const qHi = Math.floor(aHi / d)
  let r = aHi - qHi * d
  const n1 = r * 65_536 + (aLo >>> 16)
  const q1 = Math.floor(n1 / d)
  r = n1 - q1 * d
  const n0 = r * 65_536 + (aLo & 0xff_ff)
  const q0 = Math.floor(n0 / d)
  rHi = qHi
  rLo = q1 * 65_536 + q0
  return n0 - q0 * d
}

// aHi:aLo div bHi:bLo for bHi > 0 (quotient < 2^32), restoring binary division over the low 32 bits
function divBig(aHi: number, aLo: number, bHi: number, bLo: number): number {
  let remHi = 0
  let remLo = aHi
  let q = 0
  for (let i = 31; i >= 0; i--) {
    const top = remHi >>> 31
    remHi = ((remHi << 1) | (remLo >>> 31)) >>> 0
    remLo = ((remLo << 1) | ((aLo >>> i) & 1)) >>> 0
    if (top !== 0 || !gt64(bHi, bLo, remHi, remLo)) {
      sub64(remHi, remLo, bHi, bLo)
      remHi = rHi
      remLo = rLo
      q = (q | (1 << i)) >>> 0
    }
  }
  return q
}

// uFloat.pas:156
export const int2hwFloat = (i: number): hwFloat => hw(i < 0, Math.abs(i) >>> 0, 0)

// uFloat.pas:163 (Pascal returns extended; render/debug only)
export function hwFloat2Float(i: hwFloat): number {
  const v = i.Frac / TWO32 + i.Round
  return i.isNegative ? -v : v
}

// uFloat.pas:170 operator =
export const hwEq = (z1: hwFloat, z2: hwFloat): boolean =>
  z1.isNegative === z2.isNegative && z1.Round === z2.Round && z1.Frac === z2.Frac

// uFloat.pas:182 operator +
export function hwAdd(z1: hwFloat, z2: hwFloat): hwFloat {
  if (z1.isNegative === z2.isNegative) {
    add64(z1.Round, z1.Frac, z2.Round, z2.Frac)
    return hw(z1.isNegative, rHi, rLo)
  }
  if (gt64(z1.Round, z1.Frac, z2.Round, z2.Frac)) {
    sub64(z1.Round, z1.Frac, z2.Round, z2.Frac)
    return hw(z1.isNegative, rHi, rLo)
  }
  sub64(z2.Round, z2.Frac, z1.Round, z1.Frac)
  return hw(z2.isNegative, rHi, rLo)
}

// uFloat.pas:202 operator - (binary)
export function hwSub(z1: hwFloat, z2: hwFloat): hwFloat {
  if (z1.isNegative !== z2.isNegative) {
    add64(z1.Round, z1.Frac, z2.Round, z2.Frac)
    return hw(z1.isNegative, rHi, rLo)
  }
  if (gt64(z1.Round, z1.Frac, z2.Round, z2.Frac)) {
    sub64(z1.Round, z1.Frac, z2.Round, z2.Frac)
    return hw(z1.isNegative, rHi, rLo)
  }
  sub64(z2.Round, z2.Frac, z1.Round, z1.Frac)
  return hw(!z2.isNegative, rHi, rLo)
}

// uFloat.pas:222
export const isZero = (z: hwFloat): boolean => z.Round === 0 && z.Frac === 0

// uFloat.pas:227 operator <
export function hwLt(z1: hwFloat, z2: hwFloat): boolean {
  if (z1.isNegative !== z2.isNegative) return z1.isNegative
  if (z1.Round === z2.Round && z1.Frac === z2.Frac) return false
  return gt64(z1.Round, z1.Frac, z2.Round, z2.Frac) === z1.isNegative
}

// uFloat.pas:238 operator >
export function hwGt(z1: hwFloat, z2: hwFloat): boolean {
  if (z1.isNegative !== z2.isNegative) return z2.isNegative
  if (z1.Round === z2.Round && z1.Frac === z2.Frac) return false
  return gt64(z1.Round, z1.Frac, z2.Round, z2.Frac) !== z2.isNegative
}

// uFloat.pas:249 operator - (unary)
export const hwNeg = (z1: hwFloat): hwFloat => hw(!z1.isNegative, z1.Round, z1.Frac)

// uFloat.pas:256 operator * (hwFloat, hwFloat)
export function hwMul(z1: hwFloat, z2: hwFloat): hwFloat {
  mul32(z1.Round, z2.Frac)
  const aHi = rHi
  const aLo = rLo
  mul32(z1.Frac, z2.Round)
  add64(aHi, aLo, rHi, rLo)
  const sHi = rHi
  const sLo = rLo
  mul32(z1.Frac, z2.Frac)
  add64(sHi, sLo, 0, rHi)
  return hw(z1.isNegative !== z2.isNegative, (rHi + Math.imul(z1.Round, z2.Round)) >>> 0, rLo)
}

// uFloat.pas:263 operator * (hwFloat, LongInt)
export function hwMulI(z1: hwFloat, z2: number): hwFloat {
  const m = Math.abs(z2) >>> 0
  mul32(z1.Frac, m)
  return hw(z1.isNegative !== z2 < 0, (rHi + Math.imul(z1.Round, m)) >>> 0, rLo)
}

// uFloat.pas:269 operator / (hwFloat, hwFloat)
export function hwDiv(z1: hwFloat, z2: hwFloat): hwFloat {
  let round: number
  if (z2.Round === 0) {
    divU32(z1.Round, z1.Frac, z2.Frac)
    round = rLo // Pascal truncates the QWord quotient into Longword z.Round
  } else {
    round = divBig(z1.Round, z1.Frac, z2.Round, z2.Frac)
  }
  // t:= z1.QWordValue - z2.QWordValue * z.Round
  mul32(z2.Frac, round)
  const pHi = (rHi + Math.imul(z2.Round, round)) >>> 0
  sub64(z1.Round, z1.Frac, pHi, rLo)
  let tHi = rHi
  let tLo = rLo
  let resHi = round
  let resLo = 0
  if (tHi !== 0 || tLo !== 0) {
    let bHi = z2.Round
    let bLo = z2.Frac
    while ((tHi & 0xff_00_00_00) === 0 && (bHi & 0xff_00_00_00) === 0) {
      tHi = ((tHi << 8) | (tLo >>> 24)) >>> 0
      tLo = (tLo << 8) >>> 0
      bHi = ((bHi << 8) | (bLo >>> 24)) >>> 0
      bLo = (bLo << 8) >>> 0
    }
    if (bHi > 0) {
      divU32(tHi, tLo, bHi)
      add64(resHi, resLo, rHi, rLo)
      resHi = rHi
      resLo = rLo
    }
  }
  return hw(z1.isNegative !== z2.isNegative, resHi, resLo)
}

// uFloat.pas:291 operator / (hwFloat, LongInt)
export function hwDivI(z1: hwFloat, z2: number): hwFloat {
  divU32(z1.Round, z1.Frac, Math.abs(z2) >>> 0)
  return hw(z1.isNegative !== z2 < 0, rHi, rLo)
}

// uFloat.pas:311 truncates toward zero, drops bit 31 of Round
export function hwRound(t: hwFloat): number {
  const r = t.Round & 0x7f_ff_ff_ff
  return t.isNegative ? 0 - r : r // 0 - r avoids -0
}

// uFloat.pas:319
export const hwAbs = (t: hwFloat): hwFloat => hw(false, t.Round, t.Frac)

// uFloat.pas:325
export function hwSqr(t: hwFloat): hwFloat {
  mul32(t.Round, t.Frac)
  const hi2 = ((rHi << 1) | (rLo >>> 31)) >>> 0
  const lo2 = (rLo << 1) >>> 0
  mul32(t.Frac, t.Frac)
  add64((Math.imul(t.Round, t.Round) + hi2) >>> 0, lo2, 0, rHi)
  return hw(false, rHi, rLo)
}

// uFloat.pas:331 binary search square root
export function hwSqrt1(t: hwFloat): hwFloat {
  let lHi: number
  let lLo: number
  let gHi: number
  let gLo: number
  if (t.Round === 0) {
    lHi = 0
    lLo = t.Frac
    gHi = 1
    gLo = 0
  } else if (t.Round > 0xff_ff) {
    lHi = 256
    lLo = 0
    gHi = 0xff_ff
    gLo = 0xff_ff_ff_ff
  } else if (t.Round >= 256) {
    // rThreshold = 1 shl 40 (Round 256), lThreshold = 1 shl 36 (Round 16)
    lHi = 16
    lLo = 0
    gHi = 256
    gLo = 0
  } else {
    lHi = 1
    lLo = 0
    gHi = 16
    gLo = 0
  }
  while (true) {
    add64(lHi, lLo, gHi, gLo)
    // (l + r) shr 1, carry of the 64-bit add is lost as in Pascal
    const cHi = rHi >>> 1
    const cLo = ((rHi << 31) | (rLo >>> 1)) >>> 0
    const sq = hwSqr(hw(false, cHi, cLo))
    if (gt64(sq.Round, sq.Frac, t.Round, t.Frac)) {
      gHi = cHi
      gLo = cLo
    } else {
      lHi = cHi
      lLo = cLo
    }
    sub64(gHi, gLo, lHi, lLo)
    if (rHi === 0 && rLo <= 1) return hw(false, lHi, lLo)
  }
}

// uFloat.pas:369 bitwise integer square root of the QWord, result shl 16
export function hwSqrt(x: hwFloat): hwFloat {
  let tHi = 0x40_00_00_00
  let tLo = 0
  let resHi = 0
  let resLo = 0
  let qHi = x.Round
  let qLo = x.Frac
  for (let i = 0; i < 32; i++) {
    add64(resHi, resLo, tHi, tLo)
    const sHi = rHi
    const sLo = rLo
    resLo = ((resHi << 31) | (resLo >>> 1)) >>> 0
    resHi >>>= 1
    if (!gt64(sHi, sLo, qHi, qLo)) {
      sub64(qHi, qLo, sHi, sLo)
      qHi = rHi
      qLo = rLo
      add64(resHi, resLo, tHi, tLo)
      resHi = rHi
      resLo = rLo
    }
    tLo = ((tHi << 30) | (tLo >>> 2)) >>> 0
    tHi >>>= 2
  }
  return hw(false, ((resHi << 16) | (resLo >>> 16)) >>> 0, (resLo << 16) >>> 0)
}

// uFloat.pas:396
export function Distance(dx: hwFloat, dy: hwFloat): hwFloat {
  const hi = (dx.Round | dy.Round) >>> 0
  const lo = (dx.Frac | dy.Frac) >>> 0
  if (hi === 0 && lo < 0x1_00_00) return hw(false, 0, lo)
  return hwSqrt(hwAdd(hwSqr(dx), hwSqr(dy)))
}

// uFloat.pas:411 (sqr on LongInt wraps)
export const DistanceI = (dx: number, dy: number): hwFloat =>
  hwSqrt(int2hwFloat((Math.imul(dx, dx) + Math.imul(dy, dy)) | 0)) // NOSONAR LongInt wrap, not trunc

// uFloat.pas:416
export const SignAs = (num: hwFloat, signum: hwFloat): hwFloat =>
  hw(signum.isNegative, num.Round, num.Frac)

// uFloat.pas:422 negative zero counts as negative
export const hwSign = (r: hwFloat): number => (r.isNegative ? -1 : 1)

// uFloat.pas:431
export const hwSignf = (r: number): number => (r < 0 ? -1 : 1)

const fromQ = (q: number): hwFloat => hw(false, Math.floor(q / TWO32), q % TWO32)
const sinQ = (i: number): number => SinTable[i] as number

// uFloat.pas:440 Angle in 0..2048
export const AngleSin = (Angle: number): hwFloat => fromQ(sinQ(Angle < 1024 ? Angle : 2048 - Angle))

// uFloat.pas:450
export function AngleCos(Angle: number): hwFloat {
  const q = fromQ(sinQ(Angle < 1024 ? 1024 - Angle : Angle - 1024))
  return Angle > 1024 ? hwNeg(q) : q
}

// uFloat.pas:460 returns angle in -2048..2048 (cMaxAngle = 2048 = full half circle)
export function vector2Angle(x: hwFloat, y: hwFloat): number {
  const nf = hwMul(y, hwDiv(ONE, Distance(x, y)))
  const n = nf.Round * TWO32 + nf.Frac // monotone rounding keeps ordering vs table values <= 2^32
  let l = 0
  let r = 1024
  let c = 0
  let oc: number
  do {
    oc = c
    c = (l + r) >>> 1
    if (n >= sinQ(c)) l = c
    else r = c
  } while (oc !== c)
  if (x.isNegative) c = 2048 - c
  return y.isNegative ? 0 - c : c // 0 - c avoids -0
}

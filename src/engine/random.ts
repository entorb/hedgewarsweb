// Port of uRandom.pas: lagged Fibonacci generator shared by all clients (call order matters for sync).
import { hw, type hwFloat } from "./fixed.ts"

const cirbuf = new Uint32Array(64)
let n = 0

// uRandom.pas:44
export function AddRandomness(r: number): void {
  n = (n + 1) & 0x3f
  cirbuf[n] = (cirbuf[n] as number) ^ r
}

// uRandom.pas:50
function GetNext(): number {
  n = (n + 1) & 0x3f
  const v =
    ((cirbuf[(n + 40) & 0x3f] as number) + (cirbuf[(n + 9) & 0x3f] as number)) & 0x7f_ff_ff_ff
  cirbuf[n] = v
  return v
}

// uRandom.pas:61 Seed is a shortstring: bytes of the UTF-8 seed, at most 54 used
export function SetRandomSeed(Seed: string, dropAdditionalPart: boolean): void {
  n = 54
  const bytes = new TextEncoder().encode(Seed).subarray(0, 54)
  const pipe = 0x7c // '|'
  let t = 0
  while (t < bytes.length && (!dropAdditionalPart || bytes[t] !== pipe)) {
    cirbuf[t] = bytes[t] as number
    t++
  }
  for (let i = t; i <= 54; i++) cirbuf[i] = 0xa9_87_65 + 68 // odd number
  for (let i = 0; i < 2048; i++) GetNext()
}

// uRandom.pas:84 random fraction in [0, 0.5)
export function GetRandomf(): hwFloat {
  GetNext()
  return hw(false, 0, GetNext())
}

// uRandom.pas:91 0 <= result < m
export function GetRandom(m: number): number {
  GetNext()
  return GetNext() % m
}

// uRandom.pas:97
export const rndSign = (num: hwFloat): hwFloat => hw((GetNext() & 1) === 1, num.Round, num.Frac)

// test/oracle only: compact hex of the generator state (index + ring buffer)
export const randomStateDigest = (): string =>
  `${n}:${Array.from(cirbuf, (v) => v.toString(16)).join(",")}`

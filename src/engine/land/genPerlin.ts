// Port of uLandGenPerlin.pas: integer Perlin noise land (tunnels / islands).
import { lfBasic, lfObjMask } from "../consts.ts"
import { GetRandom } from "../random.ts"
import { landState } from "./land.ts"
import { FillLand } from "./outline.ts"

// uLandGenPerlin.pas:15
const p = new Int32Array(512)

// prettier-ignore
const fadear = [
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 2, 3, 3, 4, 6, 7, 9, 10, 12, 14, 17, 19, 22, 25, 29, 32, 36, 40, 45,
  49, 54, 60, 65, 71, 77, 84, 91, 98, 105, 113, 121, 130, 139, 148, 158, 167, 178, 188, 199, 211,
  222, 234, 247, 259, 273, 286, 300, 314, 329, 344, 359, 374, 390, 407, 424, 441, 458, 476, 494,
  512, 531, 550, 570, 589, 609, 630, 651, 672, 693, 715, 737, 759, 782, 805, 828, 851, 875, 899,
  923, 948, 973, 998, 1023, 1049, 1074, 1100, 1127, 1153, 1180, 1207, 1234, 1261, 1289, 1316, 1344,
  1372, 1400, 1429, 1457, 1486, 1515, 1543, 1572, 1602, 1631, 1660, 1690, 1719, 1749, 1778, 1808,
  1838, 1868, 1898, 1928, 1958, 1988, 2018, 2048, 2077, 2107, 2137, 2167, 2197, 2227, 2257, 2287,
  2317, 2346, 2376, 2405, 2435, 2464, 2493, 2523, 2552, 2580, 2609, 2638, 2666, 2695, 2723, 2751,
  2779, 2806, 2834, 2861, 2888, 2915, 2942, 2968, 2995, 3021, 3046, 3072, 3097, 3122, 3147, 3172,
  3196, 3220, 3244, 3267, 3290, 3313, 3336, 3358, 3380, 3402, 3423, 3444, 3465, 3486, 3506, 3525,
  3545, 3564, 3583, 3601, 3619, 3637, 3654, 3672, 3688, 3705, 3721, 3736, 3751, 3766, 3781, 3795,
  3809, 3822, 3836, 3848, 3861, 3873, 3884, 3896, 3907, 3917, 3928, 3937, 3947, 3956, 3965, 3974,
  3982, 3990, 3997, 4004, 4011, 4018, 4024, 4030, 4035, 4041, 4046, 4050, 4055, 4059, 4063, 4066,
  4070, 4073, 4076, 4078, 4081, 4083, 4085, 4086, 4088, 4089, 4091, 4092, 4092, 4093, 4094, 4094,
  4095, 4095, 4095, 4095, 4095, 4095, 4095,
]

// uLandGenPerlin.pas:45
function fade(t: number): number {
  const t0 = fadear[t >> 8] as number
  const t1 = t0 === fadear[255] ? t0 : (fadear[(t >> 8) + 1] as number)
  return t0 + (((t & 255) * (t1 - t0)) >> 8)
}

// uLandGenPerlin.pas:58 Pascal shr on Int64 is logical, but only the low 32 bits survive: same as floor
const lerp = (t: number, a: number, b: number): number => (a + Math.floor(((b - a) * t) / 4096)) | 0 // NOSONAR LongInt wrap

// uLandGenPerlin.pas:64
function grad(hash: number, x: number, y: number): number {
  const h = hash & 15
  let u = h < 8 ? x : y
  let v = 0
  if (h < 4) v = y
  else if (h === 12 || h === 14) v = x
  if ((h & 1) !== 0) u = 0 - u
  if ((h & 2) !== 0) v = 0 - v
  return u + v
}

// uLandGenPerlin.pas:79
function inoise(x0: number, y0: number): number {
  const N = 0x1_00_00
  const xx = (x0 >> 16) & 255
  const yy = (y0 >> 16) & 255
  const x = x0 & 0xff_ff
  const y = y0 & 0xff_ff
  const u = fade(x)
  const v = fade(y)
  const A = (p[xx] as number) + yy
  const AA = p[A] as number
  const AB = p[A + 1] as number
  const B = (p[xx + 1] as number) + yy
  const BA = p[B] as number
  const BB = p[B + 1] as number
  return lerp(
    v,
    lerp(u, grad(p[AA] as number, x, y), grad(p[BA] as number, x - N, y)),
    lerp(u, grad(p[AB] as number, x, y - N), grad(p[BB] as number, x - N, y - N)),
  )
}

// uLandGenPerlin.pas:100
function inoise_setup(): void {
  for (let i = 0; i <= 254; i++) p[i] = i + 1
  p[255] = 0
  for (let i = 0; i <= 254; i++) {
    const ii = GetRandom(256 - i) + i
    const t = p[i] as number
    p[i] = p[ii] as number
    p[ii] = t
  }
  for (let i = 0; i <= 255; i++) p[256 + i] = p[i] as number
}

// uLandGenPerlin.pas:119
const width = 4096
const height = 2048
const minY = 500
const margin = 200

const islands = (fs: number, base: number): number =>
  base + Math.trunc((Math.trunc(((25 - (fs - 1)) * 1_000_000) / 24) * base) / 1_000_000)

// uLandGenPerlin.pas:139 estimate for max. hedgehog count; param2 is 0..2, so the Pascal
// cases collapse to: tunnels 12/14/16 + max(0, fs - 1/3/5), islands with base 32/28/24
function perlinMaxHedgehogs(param1: number, param2: number): void {
  const s = landState
  const fs = s.cFeatureSize
  if (param1 === 0) {
    s.MaxHedgehogs = Math.min(24, 12 + 2 * param2 + Math.max(0, fs - 1 - 2 * param2))
  } else if (param1 === 1 && fs <= 25) {
    s.MaxHedgehogs = islands(fs, 32 - 4 * param2)
  }
  // We only want even numbers
  if (s.MaxHedgehogs > 0 && s.MaxHedgehogs % 2 === 1) s.MaxHedgehogs--
}

// uLandGenPerlin.pas:126 GenPerlin, noise pass
function fillNoise(df: number, rCutoff: number, solid: number): void {
  const { Land, LAND_WIDTH } = landState
  for (let y = minY; y < height; y++) {
    const di = Math.trunc((df * y) / height)
    const row = y * LAND_WIDTH
    for (let x = 0; x < width; x++) {
      const dj = Math.trunc((df * x) / width)
      let r = Math.trunc((((Math.abs(inoise(di, dj)) + y * 4) % 65_536) - (height - y) * 8) / 256)
      // fade on edges
      if (x < margin || x > width - margin) r = r - Math.abs(x - width / 2) + width / 2 - margin
      Land[row + x] = r < rCutoff ? 0 : solid
    }
  }
}

// uLandGenPerlin.pas:126 GenPerlin, tunnels: keep what touches the bottom, strip the rest
function keepGrounded(): void {
  const { Land, LAND_WIDTH } = landState
  // shortcut: Pascal also reads Land[height - 1, width] (out of bounds), skipped
  const last = (height - 1) * LAND_WIDTH
  for (let x = 0; x < width; x++) {
    if (Land[last + x] === lfObjMask) FillLand(x, height - 1, 0, lfBasic)
  }
  // strip all lfObjMask pixels
  for (let i = minY * LAND_WIDTH; i < Land.length; i++) if (Land[i] === lfObjMask) Land[i] = 0
}

// uLandGenPerlin.pas:126
export function GenPerlin(): void {
  const s = landState
  const param1 = Math.trunc(s.cTemplateFilter / 3)
  const param2 = s.cTemplateFilter % 3
  const rCutoff = Math.min(Math.max((26 - s.cFeatureSize) * 4, 15), 85)
  const detail = (26 - s.cFeatureSize) * 16_000 + 50_000
  const df = detail * (6 - param2 * 2)
  perlinMaxHedgehogs(param1, param2)
  inoise_setup()

  fillNoise(df, rCutoff, param1 === 0 ? lfObjMask : lfBasic)
  if (param1 === 0) keepGrounded()

  s.playWidth = width
  s.playHeight = height
  s.leftX = 0
  s.rightX = s.playWidth - 1
  s.topY = 0
  s.hasBorder = false
}

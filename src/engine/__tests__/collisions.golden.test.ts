// uCollisions vs Pascal 1.0.3 (tmp/golden/land/collgolden.pas via scripts/golden_build.sh): probe gear grid
// on generated maps with 16 collision gears, FNV-1a 32 per function group. Same formulas and order as the harness.
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import {
  AddCI,
  CalcSlopeBelowGear,
  CalcSlopeNearGear,
  CalcSlopeTangent,
  CheckAllGearsCollision,
  CheckAllGearsLineCollision,
  CheckCoordInWater,
  CheckGearsCollision,
  CheckGearsLineCollision,
  DeleteCI,
  initCollisions,
  TestCollisionX,
  TestCollisionXKick,
  TestCollisionXwithGear,
  TestCollisionXwithXYShift,
  TestCollisionY,
  TestCollisionYKick,
  TestCollisionYwithGear,
  TestCollisionYwithXYShift,
  TestRectangleForObstacle,
} from "../collisions.ts"
import { gstHHJumping, gsttmpFlag, lfAll, lfLandMask, lfNotCurHogCrate } from "../consts.ts"
import { hw, hwAdd, type hwFloat, hwSub, int2hwFloat } from "../fixed.ts"
import { TGear, type THedgehog } from "../gears/gear.ts"
import { GenPreview } from "../land/genMap.ts"
import { landState } from "../land/land.ts"
import { SetRandomSeed } from "../random.ts"
import { TGearType, TMapGen, TWorldEdge } from "../types.ts"
import { vars } from "../variables.ts"

interface TCollGolden {
  map: string
  group: string
  n: number
  fnv: number
}

const golden: TCollGolden[] = JSON.parse(
  readFileSync(new URL("fixtures/collgolden.json", import.meta.url), "utf8"),
)
const groups = ["land", "testXY", "shift", "rect", "slope", "tangent", "gears", "line", "kick"]
const NG = 16
const masks = [lfAll, lfLandMask, lfNotCurHogCrate]

const h: number[] = []
const n: number[] = []
let gs: TGear[] = []
let hh: THedgehog
let probe: TGear

function put(g: number, v: number): void {
  h[g] = Math.imul((h[g] as number) ^ v, 16_777_619) >>> 0
  n[g] = (n[g] as number) + 1
}
const putB = (g: number, b: boolean): void => put(g, b ? 1 : 0)
function putF(g: number, f: hwFloat): void {
  putB(g, f.isNegative)
  put(g, f.Round)
  put(g, f.Frac)
}

function newGear(k: TGearType, x: number, y: number, r: number): TGear {
  const g = new TGear()
  g.Kind = k
  g.X = int2hwFloat(x)
  g.Y = int2hwFloat(y)
  g.Radius = r
  g.CollisionMask = lfAll
  return g
}

function putLand(): void {
  const { Land, LAND_WIDTH: w, LAND_HEIGHT: hgt } = landState
  for (const v of Land.subarray(0, w * hgt)) put(0, v)
}

function putGa(g: number, a: { ar: TGear[]; cX: number[]; cY: number[]; Count: number }): void {
  put(g, a.Count)
  for (let i = 0; i < a.Count; i++) {
    put(g, (a.ar[i] as TGear).uid)
    put(g, (a.cX[i] as number) >>> 0)
    put(g, (a.cY[i] as number) >>> 0)
  }
}

const gearX = (i: number): number => -20 + 61 * (2 + 4 * i) + ((i * 7) % 11) - 5
const gearY = (i: number): number => -20 + 53 * ((3 + 2 * i) % 35) + ((i * 5) % 9) - 4

function setupGears(): void {
  const kinds = [TGearType.gtHedgehog, TGearType.gtMine, TGearType.gtExplosives, TGearType.gtCase]
  const radii = [9, 2, 16, 14]
  gs = []
  vars.GearsList = null
  for (let i = NG - 1; i >= 0; i--) {
    const g = newGear(kinds[i % 4] as TGearType, gearX(i), gearY(i), radii[i % 4] as number)
    g.uid = i + 1
    if (i % 2 === 1) g.State = gsttmpFlag
    g.NextGear = vars.GearsList
    vars.GearsList = g
    gs[i] = g
  }
  hh = { Gear: gs[0] } as THedgehog
  vars.CurrentHedgehog = hh
  for (const g of gs) AddCI(g)
}

function probeTests(m: number, d: number): void {
  const set = (): void => {
    probe.CollisionMask = masks[m] as number
  }
  const calls: [number, () => number][] = [
    [1, () => TestCollisionXwithGear(probe, d)],
    [1, () => TestCollisionYwithGear(probe, d)],
    [1, () => TestCollisionX(probe, d)],
    [1, () => TestCollisionY(probe, d)],
    [2, () => TestCollisionXwithXYShift(probe, hw(d < 0, 1, 0x80_00_00_00), 2, d, true)],
    [2, () => TestCollisionXwithXYShift(probe, hw(false, 3, 0x40_00_00_00), -3, d, false)],
    [2, () => TestCollisionYwithXYShift(probe, 2, -3, d, true)],
    [2, () => TestCollisionYwithXYShift(probe, -4, 1, d, false)],
  ]
  for (const [g, f] of calls) {
    set()
    put(g, f())
  }
}

function putTangent(cx: number, cy: number, testWord: number): void {
  const t = CalcSlopeTangent(probe, cx, cy, testWord)
  putB(5, t !== null)
  if (t !== null) {
    put(5, t[0] >>> 0)
    put(5, t[1] >>> 0)
  }
}

function landOnlyTests(x: number, y: number, r: number): void {
  putB(3, TestRectangleForObstacle(x - r, y - r, x + r, y + r, true))
  putB(3, TestRectangleForObstacle(x - r, y - r, x + r, y + r, false))
  putB(3, CheckCoordInWater(x, y))
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const) {
    putF(4, CalcSlopeNearGear(probe, dx, dy))
  }
  putF(4, CalcSlopeBelowGear(probe))
  probe.dX = hw(false, 0, 0x4c_cc_cc_cc)
  probe.dY = hw(false, 0, 0xb3_33_33_33)
  putTangent(x, y + r, 255)
  probe.dX = hw(true, 1, 0x20_00_00_00)
  probe.dY = hw(false, 0, 0x10_00_00_00)
  putTangent(x - r, y, 0)
  putGa(6, CheckGearsCollision(probe))
  putGa(6, CheckAllGearsCollision(probe))
  const { X, Y } = probe
  putGa(
    7,
    CheckGearsLineCollision(probe, X, Y, hwAdd(X, int2hwFloat(37)), hwSub(Y, int2hwFloat(23))),
  )
  putGa(
    7,
    CheckAllGearsLineCollision(
      probe,
      X,
      Y,
      hwSub(X, hw(false, 44, 0x80_00_00_00)),
      hwAdd(Y, int2hwFloat(9)),
    ),
  )
}

function probeAt(x: number, y: number, r: number, m: number): void {
  probe.X = int2hwFloat(x)
  probe.Y = int2hwFloat(y)
  probe.Radius = r
  probe.Hedgehog = m === 2 ? hh : null
  for (let d = -1; d <= 1; d += 2) probeTests(m, d)
  probe.CollisionMask = masks[m] as number
  if (m === 0) landOnlyTests(x, y, r)
}

function kicks(): void {
  probe.CollisionMask = lfAll
  probe.Hedgehog = null
  for (let i = 0; i < NG; i++) {
    for (let j = 0; j < 4; j++) {
      const d = 2 * (j % 2) - 1
      probe.Radius = 9
      probe.State = j >= 2 ? gstHHJumping : 0
      probe.X = int2hwFloat(gearX(i) - d * 12)
      probe.Y = int2hwFloat(gearY(i) - d * 3)
      const frac = (0x30_00_00_00 * (j + 1)) >>> 0
      probe.dX = hw(d < 0, 0, frac)
      probe.dY = hw(false, 0, 0x60_00_00_00)
      put(8, TestCollisionXKick(probe, d))
      probe.dY = hw(d < 0, 0, frac)
      put(8, TestCollisionYKick(probe, d))
    }
  }
  for (const g of gs) {
    putF(8, g.dX)
    putF(8, g.dY)
    put(8, g.State >>> 0)
    putB(8, g.Active)
    put(8, g.CollisionIndex >>> 0)
  }
}

function runMap(gen: TMapGen, filter: number): TCollGolden[] {
  h.length = 0
  n.length = 0
  for (const _ of groups) {
    h.push(2_166_136_261)
    n.push(0)
  }
  const s = landState
  s.cFeatureSize = 12
  s.cReducedQuality = 0
  s.cTemplateFilter = filter
  s.cMapGen = gen
  SetRandomSeed("hedgewars", false)
  GenPreview()
  s.cWaterLine = s.LAND_HEIGHT - 150
  s.WorldEdge = TWorldEdge.weSea
  s.leftX = 120
  s.rightX = s.LAND_WIDTH - 130
  initCollisions()
  setupGears()
  putLand()
  probe = newGear(TGearType.gtGrenade, 0, 0, 5)
  probe.uid = 99
  for (let y = -20; y < s.LAND_HEIGHT + 20; y += 53) {
    for (let x = -20; x < s.LAND_WIDTH + 20; x += 61) {
      for (let r = 0; r < 3; r++) {
        for (let m = 0; m < 3; m++) probeAt(x, y, 5 + 4 * r, m)
      }
    }
  }
  kicks()
  // delete in mixed order: exercises the cinfos swap-with-last
  for (let i = 3; i < NG; i += 4) DeleteCI(gs[i] as TGear)
  putLand()
  for (const g of gs) DeleteCI(g)
  putLand()
  return groups.map((group, g) => ({ map: "", group, n: n[g] as number, fnv: h[g] as number }))
}

const maps: [string, TMapGen, number][] = [
  ["perlin", TMapGen.mgPerlin, 3],
  ["random4", TMapGen.mgRandom, 4],
]

describe("uCollisions matches Pascal", () => {
  it.each(maps)("%s", (map, gen, filter) => {
    const want = golden.filter((e) => e.map === map)
    expect(want).toHaveLength(groups.length)
    expect(runMap(gen, filter).map((e) => ({ ...e, map }))).toEqual(want)
  })
})

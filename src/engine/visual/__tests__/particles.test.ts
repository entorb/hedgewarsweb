import { describe, expect, it, vi } from "vitest"
import { TGear, THedgehog, TTeam } from "../../gears/gear.ts"
import { themeState } from "../../land/theme.ts"
import { TVisualGearType } from "../../types.ts"
import { vars } from "../../variables.ts"
import { ChangeToSDClouds, KickFlakes } from "../particles.ts"
import {
  AddSpeechBubble,
  AddVisualGear,
  initVisualGears,
  ProcessVisualGears,
  VisualGears,
} from "../visualGears.ts"

// forced visualRandom result (null: real generator)
const rnd = vi.hoisted(() => ({ forced: null as number | null }))
vi.mock("../../events.ts", async (importOriginal) => {
  const m = await importOriginal<typeof import("../../events.ts")>()
  return { ...m, visualRandom: (n: number) => rnd.forced ?? m.visualRandom(n) }
})

describe("particle visual gears", () => {
  it("KickFlakes pushes close flakes away, chunks and ammo icons expire", () => {
    initVisualGears()
    themeState.vobCount = 10
    const flake = AddVisualGear(110, 90, TVisualGearType.vgtFlake)
    if (!flake) throw new Error("no flake")
    flake.Layer = 5
    KickFlakes(50, 100, 100)
    expect(flake?.tdX).toBeGreaterThan(0)
    expect(flake?.tdY).toBeLessThan(0)
    expect(flake?.Timer).toBe(200)
    const ammo = AddVisualGear(0, 0, TVisualGearType.vgtAmmo)
    for (let i = 0; i < 700; i++) ProcessVisualGears(1)
    expect(VisualGears).not.toContain(ammo)
  })

  it("speech bubble follows its hog, replaces the previous one and expires", () => {
    initVisualGears()
    const hh = new THedgehog(new TTeam())
    hh.Gear = new TGear()
    hh.Gear.Radius = 9
    AddSpeechBubble(hh, "hi", 1)
    AddSpeechBubble(hh, "again", 3)
    ProcessVisualGears(1)
    const g = hh.SpeechGear
    expect(g?.Text).toBe("again")
    expect(g?.Tag).toBe(30 - 19 + 9)
    expect(g?.Angle).toBe(0)
    ProcessVisualGears(1)
    expect(VisualGears).toEqual([g])
    expect(g?.Angle).toBe(1)
    for (let i = 0; i < 3000; i++) ProcessVisualGears(1)
    expect(VisualGears).toHaveLength(0)
    expect(hh.SpeechGear).toBeNull()
  })

  it("steam and fire expire, fire embers spawn", () => {
    initVisualGears()
    expect(AddVisualGear(10, 10, TVisualGearType.vgtSteam)).not.toBeNull()
    rnd.forced = 0 // doStepSteam drops a frame on every frame tick
    for (let i = 0; i < 3000; i++) ProcessVisualGears(1)
    rnd.forced = null
    expect(VisualGears).toHaveLength(0)
    expect(AddVisualGear(10, 10, TVisualGearType.vgtFire)).not.toBeNull()
    for (let i = 0; i < 3000; i++) ProcessVisualGears(1)
    expect(VisualGears).toHaveLength(0)
  })

  it("no-place warning fades out", () => {
    initVisualGears()
    const g = AddVisualGear(0, 0, TVisualGearType.vgtNoPlaceWarn, 1)
    ProcessVisualGears(1000)
    expect((g?.Tint ?? 0xff) & 0xff).toBeLessThan(0xff)
    ProcessVisualGears(1500)
    expect(VisualGears).toHaveLength(0)
  })

  it("explosions spawn embers and parts, splash/droplet/smoke ring expire", () => {
    initVisualGears()
    AddVisualGear(5, 5, TVisualGearType.vgtBigExplosion)
    ProcessVisualGears(1)
    const kinds = new Set(VisualGears.map((g) => g.Kind))
    expect(kinds.has(TVisualGearType.vgtExplPart2)).toBe(true)
    expect(kinds.has(TVisualGearType.vgtSmokeRing)).toBe(true)
    AddVisualGear(5, 5, TVisualGearType.vgtSplash)
    AddVisualGear(5, 5, TVisualGearType.vgtDroplet)
    for (let i = 0; i < 3000; i++) ProcessVisualGears(1)
    expect(VisualGears).toHaveLength(0)
  })

  it("Sudden Death swaps the clouds", () => {
    initVisualGears()
    themeState.cCloudsNumber = 2
    themeState.cSDCloudsNumber = 3
    vars.SuddenDeathDmg = true
    ChangeToSDClouds()
    vars.SuddenDeathDmg = false
    expect(VisualGears.filter((g) => g.Kind === TVisualGearType.vgtCloud)).toHaveLength(21)
  })
})

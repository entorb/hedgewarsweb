import { beforeEach, describe, expect, it } from "vitest"
import { EXPLNoGfx, gmAttack } from "../../engine/consts.ts"
import { hwRound } from "../../engine/fixed.ts"
import { initEngine } from "../../engine/game.ts"
import { doMakeExplosion } from "../../engine/gears/utils.ts"
import { TAmmoType, TGearType, TVisualGearType } from "../../engine/types.ts"
import { vars } from "../../engine/variables.ts"
import { ProcessVisualGears, VisualGears } from "../../engine/visual/visualGears.ts"
import { curGear, fire, makeLand, run, runUntil, setupGame, waitTurn } from "../scenario.ts"

beforeEach(() => {
  makeLand()
  initEngine()
})

describe("scenario driver", () => {
  it("hog next to an explosion loses health and the explosion spawns visual gears", () => {
    setupGame("scenario")
    waitTurn()
    const g = curGear()
    doMakeExplosion(hwRound(g.X), hwRound(g.Y), 30, null, 0)
    expect(g.Damage).toBeGreaterThan(0) // applied to Health by CheckHHDamage next tick
    const kinds = VisualGears.map((v) => v.Kind)
    expect(kinds).toContain(TVisualGearType.vgtExplosion)
    // explosion sprite runs 6 frames (76 ms each), then is removed
    ProcessVisualGears(600)
    expect(VisualGears.some((v) => v.Kind === TVisualGearType.vgtExplosion)).toBe(false)
  })

  it("damage shows one health tag, when stChDmg applies it", () => {
    setupGame("scenario")
    waitTurn()
    const g = curGear()
    doMakeExplosion(hwRound(g.X), hwRound(g.Y), 30, null, 0)
    const tags = () => VisualGears.filter((v) => v.Kind === TVisualGearType.vgtHealthTag)
    expect(tags()).toHaveLength(0)
    runUntil(() => g.Health < 100)
    expect(tags()).toHaveLength(1)
  })

  it("EXPLNoGfx spawns no explosion sprite", () => {
    setupGame("scenario")
    waitTurn()
    VisualGears.length = 0
    doMakeExplosion(10, 10, 30, null, EXPLNoGfx)
    expect(VisualGears.some((v) => v.Kind === TVisualGearType.vgtExplosion)).toBe(false)
  })

  it("fire aims, charges and releases the attack key", () => {
    setupGame("scenario")
    waitTurn()
    fire(TAmmoType.amBazooka, 512, 10)
    expect(curGear().Angle).toBe(512)
    expect(curGear().Message & gmAttack).toBe(0)
    run(1) // the release launches on the next hog step
    let shell = false
    for (let g = vars.GearsList; g !== null; g = g.NextGear) shell ||= g.Kind === TGearType.gtShell
    expect(shell).toBe(true)
  })
})

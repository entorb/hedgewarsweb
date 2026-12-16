import { describe, expect, it } from "vitest"
import { TMapGen } from "../../engine/types.ts"
import { engineConfig, type GameSetup, gameFlags } from "../gameConfig.ts"
import { defaultSchemes, defaultWeaponSets } from "../presets.ts"
import { newTeam } from "../teams.ts"

const [defaultScheme, proMode] = defaultSchemes
if (!(defaultScheme && proMode && defaultWeaponSets[0])) throw new Error("presets missing")

const setup: GameSetup = {
  map: {
    seed: "abc",
    theme: "Nature",
    mapgen: TMapGen.mgRandom,
    templateFilter: 0,
    featureSize: 12,
    mazeSize: 0,
  },
  scheme: defaultScheme,
  ammo: defaultWeaponSets[0].ammo,
  teams: [{ team: newTeam("Reds"), color: 0, hogCount: 2 }],
}

describe("engineConfig", () => {
  it("encodes scheme flags like gamecfgwidget.cpp getGameFlags", () => {
    expect(gameFlags(defaultScheme)).toBe(0x20_00) // random order only
    expect(gameFlags(proMode)).toBe(0x20_00 | 0x1_00_00) // + shared ammo
  })

  it("emits map, scheme and team commands in Qt frontend order", () => {
    const cfg = engineConfig(setup)
    expect(cfg.slice(0, 4)).toEqual(["TL", "etheme Nature", "eseed abc", "e$gmflags 8192"])
    expect(cfg).toContain("e$turntime 45000")
    expect(cfg).toContain("e$minestime 3000")
    expect(cfg).toContain("e$scriptparam ")
    expect(cfg).not.toContain("e$maze_size 0")
    const team = cfg.slice(cfg.indexOf("eammstore") + 1)
    expect(team).toEqual([
      `eaddteam ${"0".repeat(32)} ${0xff_02_04} Reds`,
      "egrave Statue",
      "efort Plane",
      "evoicepack Default",
      "eflag hedgewars",
      "eaddhh 0 100 Hedgehog 1",
      "ehat NoHat",
      "eaddhh 0 100 Hedgehog 2",
      "ehat NoHat",
    ])
  })

  it("splits the weapon set into its four strings", () => {
    const cfg = engineConfig(setup)
    const n = setup.ammo.length / 4
    expect(cfg).toContain(`eammloadt ${setup.ammo.slice(0, n)}`)
    expect(cfg).toContain(`eammreinf ${setup.ammo.slice(3 * n)}`)
  })
})

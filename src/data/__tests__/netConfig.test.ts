import { describe, expect, it } from "vitest"
import { TMapGen } from "../../engine/types.ts"
import { applyCfg, type CfgEntry, fromCfg, type NetSetup, toCfg } from "../netConfig.ts"
import { defaultSchemes, defaultWeaponSets, type Scheme } from "../presets.ts"

const scheme = defaultSchemes[0] as Scheme
const weapons = defaultWeaponSets[0] as { name: string; ammo: string }
const known = { maps: ["Bamboo", "Knockball"], themes: ["Nature", "Bamboo"] }

const setup = (map: Partial<NetSetup["map"]>): NetSetup => ({
  map: {
    seed: "{0b0f3f9e-1d2c-4e5f-8a9b-0c1d2e3f4a5b}",
    theme: "Nature",
    mapgen: TMapGen.mgRandom,
    templateFilter: 2,
    featureSize: 12,
    mazeSize: 0,
    ...map,
  },
  scheme,
  weaponsName: weapons.name,
  ammo: weapons.ammo,
})

const store = (entries: CfgEntry[]): Map<string, string[]> => {
  const s = new Map<string, string[]>()
  for (const [n, v] of entries) applyCfg(s, n, v)
  return s
}

describe("netConfig", () => {
  it.each([
    ["generated", setup({ templateFilter: 4 })],
    ["maze", setup({ mapgen: TMapGen.mgMaze, mazeSize: 3 })],
    ["perlin", setup({ mapgen: TMapGen.mgPerlin, mazeSize: 5, featureSize: 20 })],
    ["forts", setup({ mapgen: TMapGen.mgForts })],
    ["static map", setup({ map: "Bamboo", theme: "Bamboo" })],
    ["mission", setup({ map: "Knockball" })],
  ])("round trips %s", (_, s) => {
    const view = fromCfg(store(toCfg(s)), known)
    expect(view.unsupported).toEqual([])
    expect(view.setup).toEqual(s)
  })

  it("sends proto 59 payloads", () => {
    const cfg = new Map(toCfg(setup({})))
    expect(cfg.get("AMMO")?.[1]).toHaveLength(4 * 59)
    const sch = cfg.get("SCHEME") ?? []
    expect(sch).toHaveLength(44) // name + 43 columns, no sentries
    expect(sch.slice(0, 3)).toEqual(["Default", "false", "false"])
    expect(sch.at(-1)).toBe("!")
    expect(toCfg(setup({})).at(-1)).toEqual(["MAP", ["+rnd+"]])
    expect(toCfg(setup({ map: "" })).at(-1)).toEqual(["MAP", ["+rnd+"]]) // empty name = generated
    expect(cfg.get("MAPGEN")).toEqual(["0"])
    expect(new Map(toCfg(setup({ map: "Bamboo" }))).get("MAPGEN")).toEqual(["5"])
  })

  it("reads a 1.0.3 Qt master's fullNetConfig", () => {
    // gamecfgwidget.cpp:424-448 order: ammoChanged, seed, template, theme, schemeChanged (:650, '!'
    // before the last value), SCRIPT, MAPGEN, MAZE_SIZE, FEATURE_SIZE, then MAP (static map: MAPGEN_MAP 5)
    const pro = ["true", ...Array<string>(24).fill("false")] // switchhog on
    const nums = [
      "100",
      "15",
      "100",
      "15",
      "0",
      "3",
      "0",
      "0",
      "2",
      "0",
      "35",
      "25",
      "47",
      "5",
      "100",
      "100",
      "0",
    ]
    const qt: CfgEntry[] = [
      ["AMMO", ["Pro Mode", weapons.ammo]],
      ["SEED", ["{7e1d5c4a-0000-4000-8000-000000000001}"]],
      ["TEMPLATE", ["0"]],
      ["THEME", ["Bamboo"]],
      ["SCHEME", ["Pro Mode", ...pro, ...nums, "!x=1"]],
      ["SCRIPT", ["Normal"]],
      ["MAPGEN", ["5"]],
      ["MAZE_SIZE", ["0"]],
      ["FEATURE_SIZE", ["12"]],
      ["MAP", ["Bamboo"]],
    ]
    const { setup: s, unsupported } = fromCfg(store(qt), known)
    expect(unsupported).toEqual([])
    expect(s.map).toMatchObject({ map: "Bamboo", theme: "Bamboo", seed: qt[1]?.[1][0] })
    expect(s.scheme).toMatchObject({
      name: "Pro Mode",
      switchhog: true,
      turntime: 15,
      worldedge: 0,
    })
    expect(s.scheme.scriptparam).toBe("x=1")
    expect(s.weaponsName).toBe("Pro Mode")
  })

  it("reads the server's join config and reports unsupported values", () => {
    // handlers/common.rs get_room_config_impl: FULLMAPCONFIG, AMMO, SCHEME, SCRIPT, THEME (defaults)
    const s = store([
      ["FULLMAPCONFIG", ["12", "+rnd+", "0", "0", "seed", "0"]],
      ["AMMO", ["Default"]],
      ["SCHEME", ["Default"]],
      ["SCRIPT", ["Normal"]],
      ["THEME", ["\u{1F994}"]],
    ])
    const view = fromCfg(s, known)
    expect(view.setup.map.seed).toBe("seed")
    expect(view.setup.ammo).toBe(weapons.ammo)
    expect(view.unsupported).toEqual(["theme: \u{1F994}"])
    applyCfg(s, "MAPGEN", ["3"])
    applyCfg(s, "AMMO", ["New", "1".repeat(4 * 61)])
    expect(fromCfg(s, known).unsupported).toEqual([
      "map: hand-drawn",
      "theme: \u{1F994}",
      "weapons: New (244 digits)",
    ])
  })
})

// Room game config ↔ server CFG entries, proto 59 (Hedgewars 1.0.3 Qt frontend):
// ui/widget/gamecfgwidget.cpp fullNetConfig (send order), setParam (receive), schemeChanged/ammoChanged
// (payloads); ui/widget/mapContainer.cpp map kinds; model/gameSchemeModel.cpp spNames (scheme columns).
// Teams are not part of the room config (TEAM messages).
import { TMapGen } from "../engine/types.ts"
import type { GameSetup, MapSettings } from "./gameConfig.ts"
import { defaultSchemes, defaultWeaponSets, type Scheme } from "./presets.ts"

export type NetSetup = Omit<GameSetup, "teams">
/** CFG name and its values, as on the wire */
export type CfgEntry = [name: string, values: string[]]

// hwmap.h MapGenerator: MAPGEN_MAP = static or mission map named by MAP (our TMapGen stops at forts)
const MAPGEN_DRAWN = 3
const MAPGEN_MAP = 5
// MapModel::MapInfoRandom/Maze/Perlin/Forts names, sent as MAP for generated kinds
const GEN_MAP: Record<number, string> = {
  [TMapGen.mgRandom]: "+rnd+",
  [TMapGen.mgMaze]: "+maze+",
  [TMapGen.mgPerlin]: "+perlin+",
  [TMapGen.mgForts]: "+forts+",
}
/** proto 59 ammo string: 4 parts × 59 ammo types (proto 60 has more types) */
const AMMO_LEN = 4 * 59

// gameSchemeModel.cpp spNames 1..43 (0 = name); proto 60 inserts "sentries", so 59 sends 43 values
const SCHEME_FIELDS = [
  "switchhog",
  "divteams",
  "solidland",
  "border",
  "lowgrav",
  "laser",
  "invulnerability",
  "resethealth",
  "vampiric",
  "karma",
  "artillery",
  "randomorder",
  "king",
  "placehog",
  "sharedammo",
  "disablegirders",
  "disablelandobjects",
  "aisurvival",
  "infattack",
  "resetweps",
  "perhogammo",
  "disablewind",
  "morewind",
  "tagteam",
  "bottomborder",
  "damagefactor",
  "turntime",
  "health",
  "suddendeath",
  "caseprobability",
  "minestime",
  "minesnum",
  "minedudpct",
  "explosives",
  "airmines",
  "healthprobability",
  "healthcaseamount",
  "waterrise",
  "healthdecrease",
  "ropepct",
  "getawaytime",
  "worldedge",
  "scriptparam",
] as const satisfies readonly (keyof Scheme)[]

/** gamecfgwidget.cpp schemeChanged: QVariant strings ("true"/"false"), last value prefixed with '!' */
function schemeValues(s: Scheme): string[] {
  const values = SCHEME_FIELDS.map((f) => String(s[f] ?? ""))
  values[values.length - 1] = `!${values.at(-1)}`
  return values
}

/** fullNetConfig order (map last); generated kinds also send MAP like mapContainer's mapChanged */
export function toCfg(setup: NetSetup): CfgEntry[] {
  const { map, scheme } = setup
  return [
    ["AMMO", [setup.weaponsName ?? "", setup.ammo]],
    ["SEED", [map.seed]],
    ["TEMPLATE", [String(map.templateFilter)]],
    ["THEME", [map.theme]],
    ["SCHEME", [scheme.name, ...schemeValues(scheme)]],
    ["SCRIPT", ["Normal"]], // no game styles in the web port
    ["MAPGEN", [String(map.map ? MAPGEN_MAP : map.mapgen)]],
    ["MAZE_SIZE", [String(map.mazeSize)]],
    ["FEATURE_SIZE", [String(map.featureSize)]],
    ["MAP", [(map.map || GEN_MAP[map.mapgen]) ?? "+rnd+"]],
  ]
}

/** stores one incoming CFG; FULLMAPCONFIG (setParam: feature size, map, mapgen, maze size, seed, template) is split */
export function applyCfg(store: Map<string, string[]>, name: string, values: string[]): void {
  if (name !== "FULLMAPCONFIG") {
    store.set(name, values)
    return
  }
  const [feature, map, mapgen, maze, seed, template] = values
  for (const [k, v] of [
    ["FEATURE_SIZE", feature],
    ["MAP", map],
    ["MAPGEN", mapgen],
    ["MAZE_SIZE", maze],
    ["SEED", seed],
    ["TEMPLATE", template],
  ] as const) {
    if (v !== undefined) {
      store.set(k, [v])
    }
  }
}

export interface Known {
  maps: readonly string[]
  themes: readonly string[]
}

export interface NetConfigView {
  setup: NetSetup
  /** what this client cannot play, e.g. "map: Foo"; empty = playable */
  unsupported: string[]
}

const one = (store: Map<string, string[]>, name: string, fallback: string): string =>
  store.get(name)?.[0] ?? fallback
const int = (store: Map<string, string[]>, name: string, fallback: number): number => {
  const n = Number.parseInt(one(store, name, ""), 10)
  return Number.isNaN(n) ? fallback : n
}

function readScheme(values: string[] | undefined, bad: string[]): Scheme {
  const fallback = defaultSchemes[0] as Scheme
  const [name = "Default", ...rest] = values ?? []
  if (rest.length === 0) {
    const preset = defaultSchemes.find((s) => s.name === name)
    if (!preset) {
      bad.push(`scheme: ${name}`)
    }
    return { ...(preset ?? fallback), name }
  }
  if (rest.length !== SCHEME_FIELDS.length) {
    bad.push(`scheme: ${name} (${rest.length} values)`)
    return { ...fallback, name }
  }
  rest[rest.length - 1] = rest.at(-1)?.replace(/^!/u, "") ?? "" // NetGameSchemeModel::setNetSchemeConfig
  const out: Record<string, unknown> = { name }
  SCHEME_FIELDS.forEach((f, i) => {
    const v = rest[i] ?? ""
    const def = fallback[f]
    if (typeof def === "boolean") {
      out[f] = v === "true"
    } else if (f === "scriptparam") {
      out[f] = v || null // engine sends null and "" alike (gameConfig.ts)
    } else {
      out[f] = Number(v)
      if (Number.isNaN(out[f])) bad.push(`scheme ${f}: ${v}`)
    }
  })
  return out as unknown as Scheme
}

function readAmmo(
  values: string[] | undefined,
  bad: string[],
): Pick<NetSetup, "ammo" | "weaponsName"> {
  const [name = "Default", ammo] = values ?? []
  const preset = defaultWeaponSets.find((w) => w.name === name) ?? defaultWeaponSets[0]
  if (ammo === undefined && preset?.name !== name) {
    bad.push(`weapons: ${name}`)
  }
  if (ammo !== undefined && ammo.length !== AMMO_LEN) {
    bad.push(`weapons: ${name} (${ammo.length} digits)`)
  }
  return { weaponsName: name, ammo: ammo?.length === AMMO_LEN ? ammo : (preset?.ammo ?? "") }
}

function readMap(
  store: Map<string, string[]>,
  known: Known | undefined,
  bad: string[],
): MapSettings {
  const gen = int(store, "MAPGEN", TMapGen.mgRandom)
  const name = one(store, "MAP", "+rnd+")
  const map: MapSettings = {
    seed: one(store, "SEED", "seed"),
    theme: one(store, "THEME", ""),
    mapgen: TMapGen.mgRandom,
    templateFilter: int(store, "TEMPLATE", 0),
    featureSize: int(store, "FEATURE_SIZE", 12),
    mazeSize: int(store, "MAZE_SIZE", 0),
  }
  if (gen === MAPGEN_MAP || !name.startsWith("+")) {
    map.map = name
    if (known && !known.maps.includes(name)) bad.push(`map: ${name}`)
  } else if (gen === MAPGEN_DRAWN || !(gen in GEN_MAP)) {
    bad.push(gen === MAPGEN_DRAWN ? "map: hand-drawn" : `mapgen: ${gen}`) // drawn maps unsupported (A6)
  } else {
    map.mapgen = gen as TMapGen
  }
  if (known && !known.themes.includes(map.theme)) bad.push(`theme: ${map.theme}`)
  return map
}

/** room config from the stored CFG entries (missing ones = server defaults, RoomConfig::new) */
export function fromCfg(store: Map<string, string[]>, known?: Known): NetConfigView {
  const bad: string[] = []
  const map = readMap(store, known, bad)
  const scheme = readScheme(store.get("SCHEME"), bad)
  const script = one(store, "SCRIPT", "Normal")
  if (script !== "Normal") bad.push(`style: ${script}`)
  return { setup: { map, scheme, ...readAmmo(store.get("AMMO"), bad) }, unsupported: bad }
}

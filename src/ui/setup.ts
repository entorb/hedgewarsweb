// Local game setup (QTfrontend/ui/page/pagemultiplayer.cpp + gamecfgwidget + teamselect):
// map with live preview, scheme, weapon set, playing teams with color and hog count.

import data from "virtual:hw-data"
import type { GameSetup, MapSettings, PlayingTeam } from "../data/gameConfig.ts"
import { i18n } from "../data/i18n.ts"
import { teamColors } from "../data/presets.ts"
import { HEDGEHOGS_PER_TEAM } from "../data/teams.ts"
import { landState } from "../engine/land/land.ts"
import { TMapGen } from "../engine/types.ts"
import { cssColor, viewColor } from "../render/teamColor.ts"
import { button, el, input, select, show } from "./dom.ts"
import { drawPreview, genPreview, PREVIEW_H, PREVIEW_W } from "./mapPreview.ts"
import { showSchemeEditor } from "./schemeEditor.ts"
import { mapChooser, rulesSelects, themeChooser } from "./setupChoosers.ts"
import { randomSeed, savePrefs, state } from "./state.ts"
import { showTeamEditor } from "./teamEditor.ts"
import { showWeaponEditor } from "./weaponEditor.ts"

const MAX_TEAMS = 8 // cMaxTeams
const templateFilters = ["All", "Small", "Medium", "Large", "Cavern", "Wacky"].map(
  (t, i) => [String(i), i18n(t)] as const,
)
const hex = (c: number): string => cssColor(viewColor(c))

function playingTeams(): PlayingTeam[] {
  const out: PlayingTeam[] = []
  for (const p of state.prefs.playing) {
    const team = state.teams.find((t) => t.name === p.name)
    if (team) out.push({ team, color: p.color, hogCount: p.hogCount })
  }
  return out
}

export function buildSetup(): GameSetup | undefined {
  const scheme = state.schemes.find((s) => s.name === state.prefs.scheme) ?? state.schemes[0]
  const weapons =
    state.weaponSets.find((w) => w.name === state.prefs.weapons) ?? state.weaponSets[0]
  if (!(scheme && weapons)) return undefined
  return { map: { ...state.prefs.map }, scheme, ammo: weapons.ammo, teams: playingTeams() }
}

// Why the game cannot start yet, or "" when it can
export function startProblem(teams: readonly PlayingTeam[]): string {
  if (teams.length < 2) return i18n("Add at least two teams.")
  if (new Set(teams.map((t) => t.color)).size < 2) return i18n("All teams share one color (clan).")
  const hogs = teams.reduce((n, t) => n + t.hogCount, 0)
  if (landState.MaxHedgehogs > 0 && hogs > landState.MaxHedgehogs) {
    return i18n("Too many hedgehogs for this map (%1/%2).", hogs, landState.MaxHedgehogs)
  }
  return ""
}

// mapContainer.cpp: generated map kinds, then the static maps
const mapKinds: readonly (readonly [string, string])[] = [
  ["gen:0", i18n("Random map")],
  ["gen:1", i18n("Random maze")],
  ["gen:2", i18n("Random perlin")],
  ["gen:4", i18n("Forts")],
  ...data.maps.map((m) => [`map:${m.name}`, m.name.replaceAll("_", " ")] as const),
]
// mapContainer.cpp:284 maze styles, also used by perlin (cTemplateFilter via e$maze_size)
const mazeStyles = [
  "Small tunnels",
  "Medium tunnels",
  "Large tunnels",
  "Small islands",
  "Medium islands",
  "Large islands",
].map((t, i) => [String(i), i18n(t)] as const)

const mapKind = (map: MapSettings): string => (map.map ? `map:${map.map}` : `gen:${map.mapgen}`)

function setMapKind(map: MapSettings, kind: string): void {
  if (kind.startsWith("map:")) {
    const m = data.maps.find((x) => `map:${x.name}` === kind)
    map.map = m?.name
    map.mapgen = TMapGen.mgRandom
    if (m && data.themes.includes(m.theme)) map.theme = m.theme
  } else {
    map.map = undefined
    map.mapgen = Number(kind.slice(4)) as TMapGen
  }
}

// game.cpp StartQuick: random map type (Qt weights, images folded into random) and theme
export function randomizeQuickMap(map: MapSettings): void {
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)] as T
  const kind = pick([0, 0, 0, 1, 1, 2, 2, 4]) // ~Qt weights
  setMapKind(map, `gen:${kind}`)
  map.templateFilter = kind === 0 ? pick([1, 2, 4]) : 0
  map.featureSize = 4 + Math.floor(Math.random() * 18)
  map.theme = pick(data.themes)
}

// bumped on every preview refresh: a late image load must not replace a newer preview
let previewGen = 0

// static maps: frontend preview image and map.cfg hog limit
function drawStaticPreview(canvas: HTMLCanvasElement, name: string): void {
  landState.MaxHedgehogs = data.maps.find((m) => m.name === name)?.hogs ?? 18
  const gen = previewGen
  const img = new Image()
  img.onload = () => {
    if (gen !== previewGen) return
    const ctx = canvas.getContext("2d")
    ctx?.clearRect(0, 0, PREVIEW_W, PREVIEW_H)
    ctx?.drawImage(img, 0, 0, PREVIEW_W, PREVIEW_H)
  }
  img.src = `data/Maps/${name}/preview.png`
}

// controls that depend on the map kind
function mapOptions(map: MapSettings, refresh: () => void): HTMLElement[] {
  if (map.map) return []
  const features = input(
    i18n("Features"),
    String(map.featureSize),
    (v) => {
      map.featureSize = Number(v)
      refresh()
    },
    { type: "range", min: 1, max: 25 },
  )
  if (map.mapgen === TMapGen.mgMaze || map.mapgen === TMapGen.mgPerlin) {
    const style = select(i18n("Style"), mazeStyles, String(map.mazeSize), (v) => {
      map.mazeSize = Number(v)
      refresh()
    })
    return [style, features]
  }
  if (map.mapgen === TMapGen.mgForts) return [features]
  const filter = select(i18n("Map type"), templateFilters, String(map.templateFilter), (v) => {
    map.templateFilter = Number(v)
    refresh()
  })
  return [filter, features]
}

function mapPanel(onChange: () => void): HTMLElement {
  const map = state.prefs.map
  const canvas = el("canvas", { width: PREVIEW_W, height: PREVIEW_H, class: "preview" })
  const options = el("div", { class: "map-options" })
  const theme = el("div", {})
  const refresh = (): void => {
    previewGen++
    if (map.map) drawStaticPreview(canvas, map.map)
    else drawPreview(canvas, genPreview(map))
    onChange()
  }
  const rebuild = (): void => {
    options.replaceChildren(...mapOptions(map, refresh))
    theme.replaceChildren(
      themeChooser(map.theme, (v) => {
        map.theme = v
      }),
    )
  }
  const seed = input(i18n("Seed"), map.seed, (v) => {
    map.seed = v
    refresh()
  })
  const newSeed = (): void => {
    map.seed = randomSeed()
    const field = seed.querySelector("input")
    if (field) field.value = map.seed
    refresh()
  }
  const pickKind = (v: string): void => {
    setMapKind(map, v)
    rebuild()
    refresh()
  }
  const kind = select(i18n("Map"), mapKinds, mapKind(map), pickKind)
  const chooser = mapChooser(map.map, (name) => {
    const sel = kind.querySelector("select")
    if (sel) sel.value = `map:${name}`
    pickKind(`map:${name}`)
  })
  rebuild()
  // after the panel is attached, so a slow generation does not delay the screen
  requestAnimationFrame(refresh)
  return el(
    "fieldset",
    {},
    el("legend", {}, i18n("Map")),
    canvas,
    button(i18n("New map"), newSeed),
    kind,
    chooser,
    options,
    seed,
    theme,
  )
}

function rulesPanel(again: () => void): HTMLElement {
  return el(
    "fieldset",
    {},
    el("legend", {}, i18n("Rules")),
    ...rulesSelects(again),
    button(i18n("Edit schemes"), () => showSchemeEditor(again)),
    select(
      i18n("Weapons"),
      state.weaponSets.map((w) => w.name),
      state.prefs.weapons,
      (v) => {
        state.prefs.weapons = v
      },
    ),
    button(i18n("Edit weapons"), () => showWeaponEditor(again)),
  )
}

function teamRow(p: SetupPrefsEntry, update: () => void, rebuild: () => void): HTMLElement {
  const swatch = button(
    "",
    () => {
      p.color = (p.color + 1) % teamColors.length
      swatch.style.background = hex(teamColors[p.color] ?? 0)
      update()
    },
    {
      class: "swatch",
      title: i18n("Team color (same color = same clan)"),
      "aria-label": i18n("%1 color", p.name),
    },
  )
  swatch.style.background = hex(teamColors[p.color] ?? 0)
  const remove = (): void => {
    state.prefs.playing.splice(state.prefs.playing.indexOf(p), 1)
    rebuild()
  }
  return el(
    "div",
    { class: "row team" },
    swatch,
    el("span", { class: "grow" }, p.name),
    input(
      i18n("Hogs"),
      String(p.hogCount),
      (v) => {
        p.hogCount = Math.min(HEDGEHOGS_PER_TEAM, Math.max(1, Number(v) || 1))
        update()
      },
      { type: "number", min: 1, max: HEDGEHOGS_PER_TEAM, class: "hogcount" },
    ),
    button("✕", remove, { title: i18n("Remove team"), "aria-label": i18n("Remove %1", p.name) }),
  )
}

type SetupPrefsEntry = (typeof state.prefs.playing)[number]

function addTeamSelect(redraw: () => void): HTMLElement | null {
  const playing = new Set(state.prefs.playing.map((p) => p.name))
  const free = state.teams.filter((t) => !playing.has(t.name)).map((t) => t.name)
  if (free.length === 0 || playing.size >= MAX_TEAMS) return null
  return select(i18n("Add team"), ["", ...free], "", (name) => {
    const used = new Set(state.prefs.playing.map((p) => p.color))
    const color = Math.max(
      0,
      teamColors.findIndex((_, i) => !used.has(i)),
    )
    state.prefs.playing.push({ name, color, hogCount: 4 })
    redraw()
  })
}

export function showSetup(onBack: () => void, onStart: (setup: GameSetup) => void): void {
  const again = (): void => showSetup(onBack, onStart)
  // drop entries of deleted teams
  const names = new Set(state.teams.map((t) => t.name))
  state.prefs.playing = state.prefs.playing.filter((p) => names.has(p.name))

  const status = el("p", { class: "status", role: "status" })
  const start = button(
    i18n("Start"),
    () => {
      const setup = buildSetup()
      if (!setup) return
      void savePrefs()
      onStart(setup)
    },
    { class: "primary" },
  )
  const update = (): void => {
    status.textContent = startProblem(playingTeams())
    start.disabled = status.textContent !== ""
  }
  const teams = el(
    "fieldset",
    {},
    el("legend", {}, i18n("Teams")),
    ...state.prefs.playing.map((p) => teamRow(p, update, again)),
    addTeamSelect(again),
    button(i18n("Edit teams"), () => showTeamEditor(again)),
  )
  update()
  show(
    el(
      "section",
      { class: "menu wide", "aria-label": i18n("Local game") },
      el("h1", {}, i18n("Local game")),
      el("div", { class: "columns" }, mapPanel(update), el("div", {}, rulesPanel(again), teams)),
      status,
      el(
        "div",
        { class: "row" },
        button(i18n("Back"), () => {
          void savePrefs()
          onBack()
        }),
        start,
      ),
    ),
  )
}

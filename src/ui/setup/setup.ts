// New game, custom steps (QTfrontend/ui/page/pagemultiplayer.cpp + gamecfgwidget): map with live
// preview and theme, then scheme and weapon set. Step 1 (teams) is teamsStep.ts.

import data from "virtual:hw-data"
import type { GameSetup, MapSettings, PlayingTeam } from "../../data/gameConfig.ts"
import { i18n } from "../../data/i18n.ts"
import { loadLocale } from "../../data/locale.ts"
import { landState } from "../../engine/land/land.ts"
import { TMapGen } from "../../engine/types.ts"
import { actionBar, backButton, button, el, iconButton, input, select, show } from "../core/dom.ts"
import { randomSeed, savePrefs, state } from "../core/state.ts"
import { schemeInfo, weaponsInfo } from "../overlays/rulesInfo.ts"
import { drawPreview, genPreview, PREVIEW_H, PREVIEW_W } from "./mapPreview.ts"
import { showSchemeEditor } from "./schemeEditor.ts"
import { dice, imageChooser, mapChooser, weaponForScheme } from "./setupChoosers.ts"

const templateFilters = ["All", "Small", "Medium", "Large", "Cavern", "Wacky"].map(
  (t, i) => [String(i), i18n(t)] as const,
)

export function playingTeams(): PlayingTeam[] {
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
  return {
    map: { ...state.prefs.map },
    scheme,
    weaponsName: weapons.name,
    ammo: weapons.ammo,
    teams: playingTeams(),
  }
}

// Why the game cannot start yet, or "" when it can
// maxHogs 0 = no map chosen yet (random game: the generated map decides)
export function startProblem(
  teams: readonly PlayingTeam[],
  maxHogs = landState.MaxHedgehogs,
): string {
  if (teams.length < 2) return i18n("Add at least two teams.")
  if (new Set(teams.map((t) => t.color)).size < 2) return i18n("All teams share one color (clan).")
  const hogs = teams.reduce((n, t) => n + t.hogCount, 0)
  if (maxHogs > 0 && hogs > maxHogs) {
    return i18n("Too many hedgehogs for this map (%1/%2).", hogs, maxHogs)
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

// keepTheme: the map dice leaves the background to its own dice
function setMapKind(map: MapSettings, kind: string, keepTheme = false): void {
  if (kind.startsWith("map:")) {
    const m = data.maps.find((x) => `map:${x.name}` === kind)
    map.map = m?.name
    map.mapgen = TMapGen.mgRandom
    if (!keepTheme && m && data.themes.includes(m.theme)) map.theme = m.theme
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

// random scheme with its namesake weapon set; prefs keep the player's own choice
export function randomizeQuickRules(setup: GameSetup): void {
  const scheme = state.schemes[Math.floor(Math.random() * state.schemes.length)]
  if (!scheme) return
  const name = weaponForScheme(scheme.name) ?? "Default"
  const weapons = state.weaponSets.find((w) => w.name === name)
  setup.scheme = scheme
  if (weapons) {
    setup.ammo = weapons.ammo
    setup.weaponsName = weapons.name
  }
}

// lazy: the editor's weapon table (engine ammoz) lives in the game chunk; names need the locale
async function openWeaponEditor(onBack: () => void): Promise<void> {
  const [{ showWeaponEditor }] = await Promise.all([import("./weaponEditor.ts"), loadLocale()])
  showWeaponEditor(onBack)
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

const themeIcon = (t: string): HTMLElement =>
  el("img", { src: `data/Themes/${t}/icon.png`, alt: "", width: 32, height: 32, loading: "lazy" })

// Qt themeprompt.cpp + random theme button, as an image chooser
function backgroundChooser(map: MapSettings, rebuild: () => void): HTMLElement {
  return imageChooser({
    label: i18n("Background"),
    options: data.themes,
    value: map.theme,
    set: (v) => {
      map.theme = v
    },
    preview: themeIcon,
    roll: () => {
      map.theme = data.themes[Math.floor(Math.random() * data.themes.length)] ?? map.theme
      rebuild()
    },
  })
}

function mapPanel(onChange: () => void): HTMLElement {
  const map = state.prefs.map
  const canvas = el("canvas", { width: PREVIEW_W, height: PREVIEW_H, class: "preview" })
  const options = el("div", { class: "map-options" })
  const theme = el("div", {})
  const refresh = (): void => {
    const gen = ++previewGen
    if (map.map) {
      drawStaticPreview(canvas, map.map)
      onChange()
      return
    }
    // genPreview sets landState.MaxHedgehogs, which onChange checks
    void genPreview(map).then((alpha) => {
      if (gen !== previewGen) return
      drawPreview(canvas, alpha)
      onChange()
    })
  }
  const rebuild = (): void => {
    seedRow.hidden = Boolean(map.map) // a static map ignores the seed
    options.replaceChildren(...mapOptions(map, refresh))
    theme.replaceChildren(backgroundChooser(map, rebuild))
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
  const pickKind = (v: string, rolled: boolean): void => {
    setMapKind(map, v, rolled)
    rebuild()
    refresh()
  }
  const seedRow = el("div", { class: "row" }, seed, dice(i18n("New map"), newSeed))
  const kind = mapChooser(i18n("Map"), mapKinds, mapKind(map), pickKind)
  rebuild()
  // after the panel is attached, so a slow generation does not delay the screen
  requestAnimationFrame(refresh)
  return el(
    "fieldset",
    {},
    el("legend", {}, i18n("Map")),
    el(
      "div",
      { class: "columns" },
      el("div", { class: "stack" }, kind, theme, options),
      el("div", { class: "stack" }, canvas, seedRow),
    ),
  )
}

// the fieldset legend already names the select: keep its label for screen readers only
const srLabel = (label: HTMLLabelElement): HTMLLabelElement => {
  label.querySelector("span")?.classList.add("sr-only")
  return label
}

function rulesPanel(again: () => void): HTMLElement[] {
  const schemeText = el("p", { class: "info" })
  const weaponsText = el("p", { class: "info" })
  const showScheme = (name: string): void => {
    schemeText.textContent = schemeInfo(state.schemes.find((s) => s.name === name))
  }
  const showWeapons = (name: string): void => {
    weaponsText.textContent = weaponsInfo(
      name,
      state.schemes.map((s) => s.name),
    )
  }
  showScheme(state.prefs.scheme)
  showWeapons(state.prefs.weapons)
  const weaponsSelect = select(
    i18n("Weapons"),
    state.weaponSets.map((w) => w.name),
    state.prefs.weapons,
    (v) => {
      state.prefs.weapons = v
      showWeapons(v)
    },
  )
  const schemeSelect = select(
    i18n("Scheme"),
    state.schemes.map((s) => s.name),
    state.prefs.scheme,
    (v) => {
      state.prefs.scheme = v
      showScheme(v)
      const w = weaponForScheme(v)
      const field = weaponsSelect.querySelector("select")
      if (!(w && field)) return
      state.prefs.weapons = w
      field.value = w
      showWeapons(w)
    },
  )
  return [
    el(
      "fieldset",
      {},
      el("legend", {}, i18n("Rules")),
      srLabel(schemeSelect),
      schemeText,
      iconButton("\u270E", i18n("Edit schemes"), () => showSchemeEditor(again)),
    ),
    el(
      "fieldset",
      {},
      el("legend", {}, i18n("Weapons")),
      srLabel(weaponsSelect),
      weaponsText,
      iconButton("\u270E", i18n("Edit weapons"), () => void openWeaponEditor(again)),
    ),
  ]
}

const stepNames = [i18n("Teams"), i18n("Map"), i18n("Rules")]

interface WizardScreen {
  step: number
  body: readonly HTMLElement[]
  status?: HTMLElement
  actions: readonly HTMLElement[]
}

// New game screens: title, step indicator, content, action bar pinned to the bottom
export function showWizard({ step, body, status, actions }: WizardScreen): void {
  show(
    el(
      "section",
      { class: "menu wide wizard", "aria-label": i18n("New game") },
      el("h1", {}, i18n("New game")),
      el(
        "ol",
        { class: "steps" },
        ...stepNames.map((n, i) => el("li", i === step ? { "aria-current": "step" } : {}, n)),
      ),
      ...body,
      status,
      actionBar(...actions),
    ),
  )
}

const wizardBack = (back: () => void): HTMLButtonElement =>
  backButton(() => {
    void savePrefs()
    back()
  })

// step 2 of a custom game: map and theme; the map decides the hog limit
export function showMapStep(back: () => void, next: () => void): void {
  const status = el("p", { class: "status", role: "status" })
  const nextButton = iconButton(
    "\u2192",
    i18n("Next"),
    () => {
      void savePrefs()
      next()
    },
    { class: "primary" },
  )
  const update = (): void => {
    status.textContent = startProblem(playingTeams())
    nextButton.disabled = status.textContent !== ""
  }
  const panel = mapPanel(update)
  update()
  showWizard({ step: 1, body: [panel], status, actions: [wizardBack(back), nextButton] })
}

// step 3 of a custom game: scheme and weapon set
export function showRulesStep(back: () => void, onStart: (setup: GameSetup) => void): void {
  const again = (): void => showRulesStep(back, onStart)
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
  showWizard({
    step: 2,
    body: [el("div", { class: "columns" }, ...rulesPanel(again))],
    actions: [wizardBack(back), start],
  })
}

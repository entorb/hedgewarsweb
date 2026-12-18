// New game, step 1 (QTfrontend teamselect.cpp): playing teams, who controls them, hog counts.
// Then a random game (Qt StartQuick: random map and theme) or the custom map and rules steps.

import type { GameSetup } from "../../data/gameConfig.ts"
import { i18n } from "../../data/i18n.ts"
import { teamColors } from "../../data/presets.ts"
import { cssColor, viewColor } from "../../data/teamColor.ts"
import { HEDGEHOGS_PER_TEAM } from "../../data/teams.ts"
import { backButton, button, el, iconButton, select } from "../core/dom.ts"
import { quietFocus } from "../core/menuAudio.ts"
import { randomSeed, savePrefs, saveTeams, state } from "../core/state.ts"
import {
  buildSetup,
  playingTeams,
  randomizeQuickMap,
  randomizeQuickRules,
  showMapStep,
  showRulesStep,
  showWizard,
  startProblem,
} from "./setup.ts"
import { itemGrid } from "./setupChoosers.ts"
import { createTeam, difficultyPicker, showTeamEditor } from "./teamEditor.ts"

const MAX_TEAMS = 8 // cMaxTeams
export const hex = (c: number): string => cssColor(viewColor(c))
// accessible names per teamColors index; shortcut: names the standard palette, also in colorblind mode
export const colorNames = [
  "Red",
  "Blue",
  "Turquoise",
  "Purple",
  "Pink",
  "Green",
  "Orange",
  "Brown",
  "Yellow",
].map((n) => i18n(n))
type Entry = (typeof state.prefs.playing)[number]

const freeTeams = (): string[] => {
  const playing = new Set(state.prefs.playing.map((p) => p.name))
  return state.teams.filter((t) => !playing.has(t.name)).map((t) => t.name)
}

// range + live value: number fields are fiddly on touch screens; left/right works on gamepads
function slider(
  label: string,
  value: number,
  range: readonly [min: number, max: number],
  set: (v: number) => void,
): HTMLElement {
  const out = el("output", {}, String(value))
  const field = el("input", {
    type: "range",
    min: range[0],
    max: range[1],
    value,
    "aria-label": label,
    oninput: (e) => {
      const v = Number((e.target as HTMLInputElement).value)
      out.textContent = String(v)
      set(v)
    },
  })
  return el("div", { class: "slider" }, el("span", { class: "slider-label" }, label), field, out)
}

const DEFAULT_HOGS = 4
const sharedHogs = (): number => state.prefs.hogs ?? DEFAULT_HOGS
export const hogOptions = Array.from({ length: HEDGEHOGS_PER_TEAM }, (_, i) => String(i + 1))
// Qt hh25x25.png in front of the hedgehog count
export const hogIcon = (): HTMLElement =>
  el("img", { class: "hog-icon", src: "data/Frontend/hh25x25.png", alt: "" })

// a stored team nobody plays yet, else a new randomized bot team (renamed once its name is rolled)
function addTeam(redraw: () => void): void {
  const used = new Set(state.prefs.playing.map((p) => p.color))
  const color = Math.max(
    0,
    teamColors.findIndex((_, i) => !used.has(i)),
  )
  const name = freeTeams()[0] ?? newTeamName(redraw)
  state.prefs.playing.push({ name, color, hogCount: sharedHogs() })
}

// a new randomized bot team; the row shows its rolled name once ready
function newTeamName(redraw: () => void): string {
  const { team, ready } = createTeam()
  void ready.then(redraw)
  return team.name
}

const NEW_TEAM = "\u0000new" // option value no team name can have

// other teams playing color i: picking it joins their clan (uTeams AddTeam matches clan colors)
const clanMates = (p: Entry, i: number): string[] =>
  state.prefs.playing.filter((q) => q !== p && q.color === i).map((q) => q.name)

// all colors (Qt ColorWidget), colors of other teams marked; a pick closes the popup
const picker: { open: Entry | null } = { open: null }
function colorGrid(p: Entry, redraw: () => void): HTMLElement {
  const items = teamColors.map((c, i) => {
    const mates = clanMates(p, i)
    const name = colorNames[i] ?? ""
    return {
      value: String(i),
      title: mates.length > 0 ? i18n("%1 (clan with %2)", name, mates.join(", ")) : name,
      content: el(
        "span",
        { class: "icon", style: `background: ${hex(c)}` },
        mates.length > 0 && el("i", { class: "clan-dot" }),
      ),
    }
  })
  return itemGrid(
    items,
    String(p.color),
    (v) => {
      p.color = Number(v)
      picker.open = null
      redraw()
    },
    "item-grid color-grid",
  )
}

function teamRow(p: Entry, redraw: () => void): HTMLElement {
  const team = state.teams.find((t) => t.name === p.name)
  const swatch = button(
    "",
    () => {
      picker.open = picker.open === p ? null : p
      redraw()
    },
    {
      class: "swatch",
      title: i18n("Team color"),
      "aria-label": i18n("%1 color", p.name),
      "aria-expanded": String(picker.open === p),
      style: `background: ${hex(teamColors[p.color] ?? 0)}`,
    },
  )
  return el(
    "div",
    { class: "team-row" },
    el("div", { class: "color-pick" }, swatch, picker.open === p && colorGrid(p, redraw)),
    select(i18n("Team"), [p.name, ...freeTeams(), [NEW_TEAM, i18n("New team")]], p.name, (v) => {
      p.name = v === NEW_TEAM ? newTeamName(redraw) : v
      redraw()
    }),
    difficultyPicker(team?.difficulty ?? 0, (d) => {
      if (!team) return
      team.difficulty = d
      void saveTeams()
    }),
    el(
      "span",
      { class: "team-hogs" },
      clanMates(p, p.color).length > 0 && el("small", { class: "clan-tag" }, i18n("Clan")),
      hogIcon(),
      select(i18n("Hogs"), hogOptions, String(p.hogCount), (v) => {
        p.hogCount = Number(v) // overrides the global slider for this team until it moves again
        void savePrefs()
      }),
    ),
  )
}

// one count for all teams (web addition), each row's select can override it again: last wins
function hogSlider(redraw: () => void): HTMLElement {
  return slider(i18n("Hogs"), sharedHogs(), [1, HEDGEHOGS_PER_TEAM], (v) => {
    state.prefs.hogs = v
    for (const p of state.prefs.playing) p.hogCount = v
    redraw()
  })
}

function teamCount(redraw: () => void): HTMLElement {
  const { playing } = state.prefs
  return slider(i18n("Number of teams"), playing.length, [2, MAX_TEAMS], (n) => {
    while (playing.length > n) playing.pop()
    while (playing.length < n) addTeam(redraw)
    redraw()
  })
}

const choice = (icon: string, title: string, hint: string, onClick: () => void) =>
  el(
    "button",
    { type: "button", class: "primary choice", onclick: onClick },
    el("strong", {}, `${icon} ${title}`),
    el("small", {}, hint),
  )

// rebuilds a part of the screen and keeps the focus on the control at the same position
function refocusing(root: HTMLElement, build: () => Node[]): () => void {
  return () => {
    const controls = (): HTMLElement[] => [...root.querySelectorAll<HTMLElement>("button, select")]
    const at = controls().indexOf(document.activeElement as HTMLElement)
    root.replaceChildren(...build())
    if (at >= 0) quietFocus(controls()[Math.min(at, controls().length - 1)])
  }
}

export function showSetup(onBack: () => void, onStart: (setup: GameSetup) => void): void {
  const again = (): void => showSetup(onBack, onStart)
  const custom = (): void => showMapStep(again, () => showRulesStep(custom, onStart))
  // drop entries of deleted teams
  const names = new Set(state.teams.map((t) => t.name))
  state.prefs.playing = state.prefs.playing.filter((p) => names.has(p.name))
  // saves from before the stored slider value: the first team's count
  state.prefs.hogs ??= state.prefs.playing[0]?.hogCount ?? DEFAULT_HOGS

  const status = el("p", { class: "status", role: "status" })
  const random = choice(
    "\u{1F3B2}",
    i18n("Random game"),
    i18n("Random map, background and rules"),
    () => {
      const setup = buildSetup()
      if (!setup) return
      void savePrefs()
      randomizeQuickMap(setup.map)
      setup.map.seed = randomSeed()
      randomizeQuickRules(setup)
      onStart(setup)
    },
  )
  const customButton = choice(
    "\u2699",
    i18n("Custom game"),
    i18n("Choose map, rules and weapons"),
    () => {
      void savePrefs()
      custom()
    },
  )
  const rows = el("div", { class: "team-rows" })
  const redraw = refocusing(rows, () => {
    void savePrefs() // the setup survives leaving the screen any way
    status.textContent = startProblem(playingTeams(), 0)
    random.disabled = status.textContent !== ""
    customButton.disabled = random.disabled
    return state.prefs.playing.map((p) => teamRow(p, redraw))
  })
  // the count and hog sliders stay out of `rows`: a redraw would drop them mid-drag
  const teams = el(
    "fieldset",
    {},
    el("legend", {}, i18n("Teams")),
    teamCount(redraw),
    hogSlider(redraw),
    rows,
    iconButton("\u270E", i18n("Edit teams"), () => showTeamEditor(again)),
  )
  redraw()
  showWizard({
    step: 0,
    body: [teams],
    status,
    actions: [
      backButton(() => {
        void savePrefs()
        onBack()
      }),
      random,
      customButton,
    ],
  })
}

// Team editor (QTfrontend/ui/page/pageeditteam.cpp): name, bot level, grave, fort, flag, voice,
// hog names and hats, random generators from namegen.cpp.

import data from "virtual:hw-data"
import { i18n } from "../data/i18n.ts"
import { uniqueName } from "../data/rules.ts"
import { createNamegen, newTeam, type Team } from "../data/teams.ts"
import { effectiveBinds } from "../input/binds.ts"
import { bindsEditor } from "./bindsEditor.ts"
import { button, el, input, select, show } from "./dom.ts"
import { itemGrid } from "./setupChoosers.ts"
import { saveTeams, state } from "./state.ts"

const DATA = "data"

const namegen = createNamegen(data, async (path) => {
  const res = await fetch(`${DATA}/${path}`)
  return res.ok ? res.text() : ""
})

export const difficultyNames: readonly (readonly [string, string])[] = [
  ["0", i18n("Human")],
  ...[1, 2, 3, 4, 5].map((l) => [String(l), i18n("Computer (Level %1)", 6 - l)] as const),
]

// First 32×32 frame of a sprite strip (hats, graves, fort icons)
const icon = (path: string): HTMLElement =>
  el("i", { class: "icon", style: `background-image: url("${DATA}/${encodeURI(path)}")` })

interface PickerProps {
  label: string
  options: readonly string[]
  value: string
  set: (v: string) => void
  preview: (v: string) => HTMLElement
  roll?: () => void
}

// Qt dice button: re-roll one item (pageeditteam.cpp btnRandom*)
const dice = (title: string, roll: () => void): HTMLButtonElement =>
  button("\u{1F3B2}", roll, { title, "aria-label": title })

// pageeditteam.cpp testSound: one of five voice lines, missing files are ignored
const testLines = ["Illgetyou", "Incoming", "Stupid", "Coward", "Firstblood"]
function playVoice(voice: string): void {
  const line = namegen.pick(testLines)
  void new Audio(`${DATA}/Sounds/voices/${encodeURIComponent(voice)}/${line}.ogg`)
    .play()
    .catch(() => undefined)
}

function renameTeam(team: Team, wanted: string, redraw: () => void): void {
  if (!wanted || wanted === team.name) return
  const others = state.teams.filter((t) => t !== team).map((t) => t.name)
  const name = uniqueName(wanted, others)
  // Qt renames to "name (2)" and tells the user
  if (name !== wanted) {
    globalThis.alert(
      i18n(
        "The team name '%1' is already taken, so your team has been renamed to '%2'.",
        wanted,
        name,
      ),
    )
  }
  // the setup screen refers to playing teams by name
  for (const p of state.prefs.playing) if (p.name === team.name) p.name = name
  team.name = name
  redraw() // the input shows the resolved name
}

// Select with a preview image that follows the choice
function picker({ label, options, value, set, preview, roll }: PickerProps): HTMLElement {
  let img = preview(value)
  const sel = select(label, options, value, (v) => {
    set(v)
    const next = preview(v)
    img.replaceWith(next)
    img = next
  })
  return el("div", { class: "row" }, sel, img, roll && dice(i18n("Randomize %1", label), roll))
}

// Qt hatprompt.cpp: grid of all hats behind the current one
function hatPicker(hog: { hat: string }): HTMLElement {
  let cur = icon(`Graphics/Hats/${hog.hat}.png`)
  const name = el("span", {}, hog.hat)
  const summary = el("summary", {}, i18n("Hat "), cur, name)
  const items = data.hats.map((h) => ({
    value: h,
    title: h,
    content: icon(`Graphics/Hats/${h}.png`),
  }))
  return el(
    "details",
    { class: "hat-chooser" },
    summary,
    itemGrid(items, hog.hat, (v) => {
      hog.hat = v
      const next = icon(`Graphics/Hats/${v}.png`)
      cur.replaceWith(next)
      cur = next
      name.textContent = v
    }),
  )
}

const flagImg = (f: string): HTMLElement =>
  el("img", { class: "flag", alt: "", src: `${DATA}/Graphics/Flags/${encodeURI(f)}.png` })

function teamFields(team: Team, redraw: () => void): HTMLElement {
  const rollTo =
    (key: "grave" | "fort" | "flag" | "voice", list: readonly string[]) => (): void => {
      team[key] = namegen.pick(list)
      redraw()
    }
  return el(
    "div",
    { class: "fields" },
    el(
      "div",
      { class: "row" },
      input(i18n("Name"), team.name, (v) => renameTeam(team, v.trim(), redraw), { maxlength: 40 }),
      dice(i18n("Randomize team name"), () => void namegen.randomTeamName(team).then(redraw)),
    ),
    select(i18n("Player"), difficultyNames, String(team.difficulty), (v) => {
      team.difficulty = Number(v)
    }),
    picker({
      label: i18n("Grave"),
      roll: rollTo("grave", data.graves),
      options: data.graves,
      value: team.grave,
      set: (v) => {
        team.grave = v
      },
      preview: (v) => icon(`Graphics/Graves/${v}.png`),
    }),
    picker({
      label: i18n("Fort"),
      roll: rollTo("fort", data.forts),
      options: data.forts,
      value: team.fort,
      set: (v) => {
        team.fort = v
      },
      preview: (v) => icon(`Forts/${v}-icon.png`),
    }),
    picker({
      label: i18n("Flag"),
      roll: rollTo("flag", data.flags),
      options: data.flags,
      value: team.flag,
      set: (v) => {
        team.flag = v
      },
      preview: flagImg,
    }),
    el(
      "div",
      { class: "row" },
      select(i18n("Voice"), data.voices, team.voice, (v) => {
        team.voice = v
      }),
      button("\u25B6", () => playVoice(team.voice), {
        title: i18n("Play a random example of this voice"),
        "aria-label": i18n("Play voice"),
      }),
      dice(i18n("Randomize voice"), rollTo("voice", data.voices)),
    ),
  )
}

function hogFields(team: Team, redraw: () => void): HTMLElement {
  return el(
    "div",
    { class: "hogs" },
    ...team.hogs.map((hog, i) =>
      el(
        "div",
        { class: "row" },
        input(
          i18n("Hog %1", i + 1),
          hog.name,
          (v) => {
            hog.name = v.trim() || hog.name
          },
          { maxlength: 40 },
        ),
        dice(
          i18n("Randomize name of hog %1", i + 1),
          () => void namegen.randomHogNameAt(team, i).then(redraw),
        ),
        hatPicker(hog),
      ),
    ),
  )
}

// Qt pageeditteam: keys of this team; unset follows the global keys from the settings
function teamKeys(team: Team): HTMLElement {
  return el(
    "details",
    {},
    el("summary", {}, i18n("Keys of this team")),
    bindsEditor(
      () => effectiveBinds(team.binds, state.settings.binds),
      (b) => {
        team.binds = b // NOSONAR
      },
    ),
  )
}

// bumped whenever the editor is (re)drawn: pending randomizations of a replaced editor are dropped
let editorGen = 0

export function showTeamEditor(onBack: () => void, selected = 0): void {
  const gen = ++editorGen
  const team = state.teams[selected] ?? state.teams[0]
  const redraw = (): void => showTeamEditor(onBack, selected)
  const randomize = (run: (t: Team) => Promise<void>) => (): void => {
    if (!team) return
    const before = JSON.stringify(team)
    const copy = structuredClone(team)
    void run(copy).then(() => {
      // editor replaced, or the team was edited meanwhile: drop the result instead of overwriting
      if (gen !== editorGen || JSON.stringify(team) !== before) return
      Object.assign(team, { ...copy, name: team.name })
      renameTeam(team, copy.name, redraw)
      redraw()
    })
  }
  const back = (): void => {
    editorGen++ // drop pending randomizations of this editor
    void saveTeams()
    onBack()
  }
  const add = (): void => {
    state.teams.push(
      newTeam(
        uniqueName(
          "Team",
          state.teams.map((t) => t.name),
        ),
      ),
    )
    showTeamEditor(onBack, state.teams.length - 1)
  }
  const remove = (): void => {
    // the game needs two teams: keep at least that many
    if (state.teams.length <= 2 || !globalThis.confirm(i18n("Delete team '%1'?", team?.name ?? "")))
      return
    state.teams.splice(selected, 1)
    state.prefs.playing = state.prefs.playing.filter((p) => p.name !== team?.name)
    showTeamEditor(onBack, 0)
  }
  show(
    el(
      "section",
      { class: "menu wide", "aria-label": i18n("Edit teams") },
      el("h1", {}, i18n("Teams")),
      el(
        "div",
        { class: "row" },
        select(
          i18n("Team"),
          state.teams.map((t, i) => [String(i), t.name] as const),
          String(selected),
          (v) => showTeamEditor(onBack, Number(v)),
        ),
        button(i18n("New"), add),
        button(i18n("Delete"), remove, { disabled: state.teams.length <= 2 }),
      ),
      team && el("div", { class: "columns" }, teamFields(team, redraw), hogFields(team, redraw)),
      team && teamKeys(team),
      el(
        "div",
        { class: "row" },
        button(i18n("Random hats"), () => {
          if (!team) return
          namegen.randomTeamHats(team)
          redraw()
        }),
        button(i18n("Random names"), randomize(namegen.randomHogNames)),
        button(i18n("Random team"), randomize(namegen.randomEverything)),
        button(i18n("Back"), back),
      ),
    ),
  )
}

// Team editor (QTfrontend/ui/page/pageeditteam.cpp): name, bot level, grave, fort, flag, voice,
// hog names and hats, random generators from namegen.cpp.
import data from "virtual:hw-data"
import { uniqueName } from "../data/rules.ts"
import { createNamegen, newTeam, type Team } from "../data/teams.ts"
import { button, el, input, select, show } from "./dom.ts"
import { showTeamKeys } from "./settings.ts"
import { saveTeams, state } from "./state.ts"

const DATA = "data"

const namegen = createNamegen(data, async (path) => {
  const res = await fetch(`${DATA}/${path}`)
  return res.ok ? res.text() : ""
})

export const difficultyNames: readonly (readonly [string, string])[] = [
  ["0", "Human"],
  ...[1, 2, 3, 4, 5].map((l) => [String(l), `Bot level ${l}`] as const),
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
}

function renameTeam(team: Team, name: string): void {
  if (!name || state.teams.some((t) => t.name === name)) return
  // the setup screen refers to playing teams by name
  for (const p of state.prefs.playing) if (p.name === team.name) p.name = name
  team.name = name
}

// Select with a preview image that follows the choice
function picker({ label, options, value, set, preview }: PickerProps): HTMLElement {
  let img = preview(value)
  const sel = select(label, options, value, (v) => {
    set(v)
    const next = preview(v)
    img.replaceWith(next)
    img = next
  })
  return el("div", { class: "row" }, sel, img)
}

const flagImg = (f: string): HTMLElement =>
  el("img", { class: "flag", alt: "", src: `${DATA}/Graphics/Flags/${encodeURI(f)}.png` })

function teamFields(team: Team): HTMLElement {
  return el(
    "div",
    { class: "fields" },
    input("Name", team.name, (v) => renameTeam(team, v.trim()), { maxlength: 40 }),
    select("Player", difficultyNames, String(team.difficulty), (v) => {
      team.difficulty = Number(v)
    }),
    picker({
      label: "Grave",
      options: data.graves,
      value: team.grave,
      set: (v) => {
        team.grave = v
      },
      preview: (v) => icon(`Graphics/Graves/${v}.png`),
    }),
    picker({
      label: "Fort",
      options: data.forts,
      value: team.fort,
      set: (v) => {
        team.fort = v
      },
      preview: (v) => icon(`Forts/${v}-icon.png`),
    }),
    picker({
      label: "Flag",
      options: data.flags,
      value: team.flag,
      set: (v) => {
        team.flag = v
      },
      preview: flagImg,
    }),
    select("Voice", data.voices, team.voice, (v) => {
      team.voice = v
    }),
  )
}

function hogFields(team: Team): HTMLElement {
  return el(
    "div",
    { class: "hogs" },
    ...team.hogs.map((hog, i) =>
      el(
        "div",
        { class: "row" },
        input(
          `Hog ${i + 1}`,
          hog.name,
          (v) => {
            hog.name = v.trim() || hog.name
          },
          { maxlength: 40 },
        ),
        picker({
          label: "Hat",
          options: data.hats,
          value: hog.hat,
          set: (v) => {
            hog.hat = v
          },
          preview: (v) => icon(`Graphics/Hats/${v}.png`),
        }),
      ),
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
      renameTeam(team, copy.name)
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
    if (state.teams.length > 2) state.teams.splice(selected, 1)
    showTeamEditor(onBack, 0)
  }
  show(
    el(
      "section",
      { class: "menu wide", "aria-label": "Edit teams" },
      el("h1", {}, "Teams"),
      el(
        "div",
        { class: "row" },
        select(
          "Team",
          state.teams.map((t, i) => [String(i), t.name] as const),
          String(selected),
          (v) => showTeamEditor(onBack, Number(v)),
        ),
        button("New", add),
        button("Delete", remove, { disabled: state.teams.length <= 2 }),
      ),
      team && el("div", { class: "columns" }, teamFields(team), hogFields(team)),
      el(
        "div",
        { class: "row" },
        button("Random names", randomize(namegen.randomHogNames)),
        button("Random team", randomize(namegen.randomEverything)),
        team &&
          button("Keys", () => {
            editorGen++ // drop pending randomizations: they would redraw over the keys screen
            showTeamKeys(team, redraw)
          }),
        button("Back", back),
      ),
    ),
  )
}

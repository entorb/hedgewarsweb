// Team editor (QTfrontend/ui/page/pageeditteam.cpp): name, bot level, grave, fort, flag, voice,
// hog names and hats, random generators from namegen.cpp.

import data from "virtual:hw-data"
import { i18n, lang } from "../../data/i18n.ts"
import { uniqueName } from "../../data/rules.ts"
import { randomTeamName } from "../../data/teamNames.ts"
import {
  createNamegen,
  localizedDefaultVoice,
  NEW_BOT_DIFFICULTY,
  newTeam,
  rollableVoices,
  type Team,
  voiceOptions,
} from "../../data/teams.ts"
import { actionBar, backButton, button, el, input, select, show } from "../core/dom.ts"
import { readData, saveTeams, state } from "../core/state.ts"
import { openAlert, openConfirm } from "../overlays/dialog.ts"
import { dice, imageChooser } from "./setupChoosers.ts"

const DATA = "data"

const namegen = createNamegen(data, readData)

// roll looks and name like Qt's dice
async function randomizeNewTeam(team: Team): Promise<void> {
  const before = JSON.stringify(team)
  const copy = structuredClone(team)
  await namegen.randomEverything(copy)
  // edited while rolling (editor shows the team at once): keep the user's changes
  if (JSON.stringify(team) !== before) {
    return
  }
  // voice of the menu language, like Qt's first team (namegen.cpp getLocalizedDefaultVoice)
  const voice = localizedDefaultVoice(data.voices, lang)
  Object.assign(team, { ...copy, name: team.name, difficulty: team.difficulty, voice })
  const name = uniqueName(
    randomTeamName(),
    state.teams.filter((t) => t !== team).map((t) => t.name),
  )
  for (const p of state.prefs.playing) if (p.name === team.name) p.name = name
  team.name = name
  void saveTeams()
}

// "Number of teams" slider and "New" button: a randomized weakest-bot team, renamed once rolled
export function createTeam(): { team: Team; ready: Promise<void> } {
  const team = newTeam(
    uniqueName(
      i18n("Team"),
      state.teams.map((t) => t.name),
    ),
    NEW_BOT_DIFFICULTY,
  )
  state.teams.push(team)
  return { team, ready: randomizeNewTeam(team) }
}

export const difficultyNames: readonly (readonly [string, string])[] = [
  ["0", i18n("Human")],
  // engine 5 (weakest) .. 1 (strongest), listed as Level 1 .. 5
  ...[5, 4, 3, 2, 1].map(
    (l) => [String(l), `${i18n("Computer")} ${i18n("Level %1", 6 - l)}`] as const,
  ),
]

const difficultyName = (d: number): string =>
  difficultyNames.find(([v]) => v === String(d))?.[1] ?? ""

/** Qt botlevels icon: hedgehog (human) or hedgehog with a strength bar (pageeditteam.cpp CBTeamLvl), named */
export const difficultyIcon = (difficulty: number): HTMLElement =>
  el(
    "span",
    { class: "level-badge" },
    el("img", {
      class: "level-icon",
      src: `${DATA}/Frontend/botlevels/${difficulty}.png`,
      alt: "",
    }),
    el("small", {}, difficultyName(difficulty)),
  )

/** Human, Level 1 .. 5 as image buttons (aria-pressed); onChange gets the engine difficulty */
export function difficultyPicker(difficulty: number, onChange: (d: number) => void): HTMLElement {
  const buttons = difficultyNames.map(([v, name]) =>
    button("", () => pick(Number(v)), {
      title: name,
      "aria-label": name,
      "data-value": v,
    }),
  )
  // touch has no tooltips: the choice is named below the icons
  const caption = el("small", { class: "level-name", "aria-hidden": "true" })
  const mark = (d: number): void => {
    for (const b of buttons) {
      b.setAttribute("aria-pressed", String(b.dataset.value === String(d)))
    }
    caption.textContent = difficultyName(d)
  }
  const pick = (d: number): void => {
    mark(d)
    onChange(d)
  }
  for (const b of buttons) {
    b.append(el("img", { src: `${DATA}/Frontend/botlevels/${b.dataset.value}.png`, alt: "" }))
  }
  mark(difficulty)
  return el(
    "div",
    { class: "level-pick", role: "group", "aria-label": i18n("Player") },
    el("div", { class: "level-icons" }, ...buttons),
    caption,
  )
}

// First 32×32 frame of a sprite strip (hats, graves, fort icons)
const icon = (path: string): HTMLElement =>
  el("i", { class: "icon", style: `background-image: url("${DATA}/${encodeURI(path)}")` })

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
  // the setup screen refers to playing teams by name
  for (const p of state.prefs.playing) if (p.name === team.name) p.name = name
  team.name = name
  redraw() // show the resolved name; before the alert, a redraw would wipe it from #ui
  if (name !== wanted) {
    openAlert(
      i18n(
        "The team name '%1' is already taken, so your team has been renamed to '%2'.",
        wanted,
        name,
      ),
    )
  }
}

// Qt hatprompt.cpp: grid of all hats behind the current one
const hatPicker = (hog: { hat: string }): HTMLElement =>
  imageChooser({
    label: i18n("Hat"),
    options: data.hats,
    value: hog.hat,
    set: (v) => {
      hog.hat = v
    },
    preview: (v) => icon(`Graphics/Hats/${v}.png`),
  })

const flagImg = (f: string): HTMLElement =>
  el("img", {
    class: "flag",
    alt: "",
    loading: "lazy",
    src: `${DATA}/Graphics/Flags/${encodeURI(f)}.png`,
  })

// a redraw would move the cursor and swallow the click that left the field
function nameField(team: Team): HTMLElement {
  const commit = (e: Event): void => {
    const field = e.target as HTMLInputElement
    const relabel = (): void => {
      const option = document.querySelector<HTMLSelectElement>("#ui .team-select select")
      const selected = option?.selectedOptions[0]
      if (selected) selected.textContent = team.name
    }
    renameTeam(team, field.value.trim(), relabel)
    field.value = team.name
  }
  return input(i18n("Name"), team.name, () => undefined, { maxlength: 40, onchange: commit })
}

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
      nameField(team),
      dice(i18n("Randomize team name"), () => {
        const others = state.teams.filter((t) => t !== team).map((t) => t.name)
        renameTeam(team, uniqueName(randomTeamName(), others), redraw)
      }),
    ),
    el(
      "div",
      { class: "row" },
      el("span", { class: "field-label" }, i18n("Player")),
      difficultyPicker(team.difficulty, (d) => {
        team.difficulty = d
      }),
    ),
    el(
      "div",
      { class: "tiles" },
      imageChooser({
        label: i18n("Grave"),
        roll: rollTo("grave", data.graves),
        options: data.graves,
        value: team.grave,
        set: (v) => {
          team.grave = v
        },
        preview: (v) => icon(`Graphics/Graves/${v}.png`),
      }),
      imageChooser({
        label: i18n("Fort"),
        roll: rollTo("fort", data.forts),
        options: data.forts,
        value: team.fort,
        set: (v) => {
          team.fort = v
        },
        preview: (v) => icon(`Forts/${v}-icon.png`),
      }),
      imageChooser({
        label: i18n("Flag"),
        roll: rollTo("flag", data.flags),
        options: data.flags,
        value: team.flag,
        set: (v) => {
          team.flag = v
        },
        preview: flagImg,
      }),
    ),
    el(
      "div",
      { class: "row" },
      select(i18n("Voice"), voiceOptions(data.voices), team.voice, (v) => {
        team.voice = v
      }),
      button("\u25B6", () => playVoice(team.voice), {
        title: i18n("Play a random example of this voice"),
        "aria-label": i18n("Play voice"),
      }),
      dice(i18n("Randomize voice"), rollTo("voice", rollableVoices(data.voices))),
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

function teamSelect(selected: number, pick: (i: number) => void): HTMLElement {
  const label = select(
    i18n("Team"),
    state.teams.map((t, i) => [String(i), t.name] as const),
    String(selected),
    (v) => pick(Number(v)),
  )
  label.classList.add("team-select")
  return label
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
    const { team: fresh, ready } = createTeam()
    showTeamEditor(onBack, state.teams.length - 1)
    const drawn = editorGen
    void ready.then(() => {
      if (drawn === editorGen) showTeamEditor(onBack, state.teams.indexOf(fresh))
    })
  }
  const remove = (): void => {
    // the game needs two teams: keep at least that many
    if (state.teams.length <= 2) return
    const name = team?.name ?? ""
    openConfirm({ title: i18n("Delete team '%1'?", name), ok: i18n("Delete") }, () => {
      state.teams.splice(selected, 1)
      state.prefs.playing = state.prefs.playing.filter((p) => p.name !== name)
      showTeamEditor(onBack, 0)
    })
  }
  show(
    el(
      "section",
      { class: "menu wide", "aria-label": i18n("Edit teams") },
      el("h1", {}, i18n("Teams")),
      el(
        "div",
        { class: "row picker-row" },
        teamSelect(selected, (i) => showTeamEditor(onBack, i)),
        button(i18n("New"), add),
        button(i18n("Delete"), remove, { disabled: state.teams.length <= 2 }),
      ),
      team && el("div", { class: "columns" }, teamFields(team, redraw), hogFields(team, redraw)),
      el(
        "div",
        { class: "row wrap" },
        button(i18n("Random hats"), () => {
          if (!team) return
          namegen.randomTeamHats(team)
          redraw()
        }),
        button(i18n("Random names"), randomize(namegen.randomHogNames)),
        button(i18n("Random team"), randomize(namegen.randomEverything)),
      ),
      actionBar(backButton(back)),
    ),
  )
}

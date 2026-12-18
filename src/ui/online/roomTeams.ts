// Room teams (QTfrontend TeamSelWidget in a net room): playing teams with owner, color and hog
// count (the master edits them: TEAM_COLOR/HH_NUM), own saved teams to add (ADD_TEAM).

import { i18n } from "../../data/i18n.ts"
import { teamColors } from "../../data/presets.ts"
import { HEDGEHOGS_PER_TEAM, type Team } from "../../data/teams.ts"
import { button, el, iconButton, select } from "../core/dom.ts"
import { quietFocus } from "../core/menuAudio.ts"
import { saveTeams, state } from "../core/state.ts"
import { itemGrid } from "../setup/setupChoosers.ts"
import { difficultyIcon, difficultyPicker, showTeamEditor } from "../setup/teamEditor.ts"
import { colorNames, hex } from "../setup/teamsStep.ts"
import type { Panel } from "./chat.ts"
import { isMaster, type LobbyState } from "./lobbyState.ts"

/** room.max_teams default (server MAX_TEAMS_IN_ROOM = cMaxTeams) */
export const MAX_ROOM_TEAMS = 8

export interface TeamActions {
  add: (team: Team) => void
  remove: (name: string) => void
  color: (name: string, color: number) => void
  hogs: (name: string, hogCount: number) => void
}

const hogOptions = Array.from({ length: HEDGEHOGS_PER_TEAM }, (_, i) => String(i + 1))
// Qt hh25x25.png in front of the hedgehog count
const hogIcon = (): HTMLElement =>
  el("img", { class: "hog-icon", src: "data/Frontend/hh25x25.png", alt: "" })
const swatchStyle = (color: number): string => `background: ${hex(teamColors[color] ?? 0)}`

/** swatch button opening a grid of all team colors (the server checks nothing more) */
function colorChooser(name: string, color: number, set: (c: number) => void): HTMLElement {
  const swatch = button("", () => toggle(grid.hidden !== false), {
    class: "swatch",
    title: i18n("Team color"),
    "aria-label": i18n("%1 color", name),
    "aria-expanded": "false",
    style: swatchStyle(color),
  })
  const items = teamColors.map((c, i) => ({
    value: String(i),
    title: colorNames[i] ?? "",
    content: el("span", { class: "icon", style: `background: ${hex(c)}` }),
  }))
  const grid = itemGrid(
    items,
    String(color),
    (v) => {
      set(Number(v))
      swatch.setAttribute("style", swatchStyle(Number(v)))
      toggle(false)
      swatch.focus()
    },
    "item-grid color-grid",
  )
  const toggle = (open: boolean): void => {
    grid.hidden = !open
    swatch.setAttribute("aria-expanded", String(open))
  }
  toggle(false)
  return el("div", { class: "color-pick" }, swatch, grid)
}
// label text only for screen readers: the row shows the value
const compact = (l: HTMLLabelElement): HTMLLabelElement => {
  l.querySelector("span")?.classList.add("sr-only")
  return l
}
/** single-player team editor; own room teams that changed are re-added (the server keeps ADD_TEAM data) */
export function editTeams(s: LobbyState, act: TeamActions, back: () => void): void {
  const before = new Map(state.teams.map((t) => [t, JSON.stringify(t)]))
  const inRoom = new Set(s.teams.filter((t) => t.owner === s.me).map((t) => t.team.name))
  const first = state.teams.findIndex((t) => inRoom.has(t.name))
  showTeamEditor(
    () => {
      for (const [team, json] of before) {
        const { name } = JSON.parse(json) as Team
        // a deleted team is the unchanged object spliced out of state.teams
        const kept = state.teams.includes(team)
        if (!inRoom.has(name) || (kept && JSON.stringify(team) === json)) {
          continue
        }
        act.remove(name)
        if (kept) {
          act.add(team)
        }
      }
      back()
    },
    Math.max(first, 0),
  )
}

export function teamsPanel(
  s: LobbyState,
  saved: () => Team[],
  act: TeamActions,
  edit: () => void,
): Panel {
  const list = el("ul", { class: "room-teams", "aria-label": i18n("Teams") })
  const picker = el("div", { class: "room-team-picker" })
  const signature = (): string =>
    JSON.stringify([
      s.teams.map((t) => [t.team.name, t.owner, t.color, t.hogCount, t.team.difficulty]),
      s.pendingTeams.map((t) => t.name),
      saved().map((t) => t.name),
      isMaster(s, s.me),
    ])
  let drawn = ""
  // own edits update the state before sending: no redraw, keeps focus in the select
  const edited = (): void => {
    drawn = signature()
  }
  const row = (t: LobbyState["teams"][number]): HTMLElement => {
    const { name } = t.team
    const master = isMaster(s, s.me)
    const swatch = master
      ? colorChooser(name, t.color, (c) => {
          act.color(name, c)
          edited()
        })
      : el("i", { class: "team-dot", style: swatchStyle(t.color) })
    const controls = master
      ? [
          hogIcon(),
          compact(
            select(i18n("Hogs"), hogOptions, String(t.hogCount), (v) => {
              act.hogs(name, Number(v))
              edited()
            }),
          ),
        ]
      : [
          el(
            "span",
            { class: "team-hogs", title: i18n("Hogs") },
            hogIcon(),
            el("span", { class: "sr-only" }, i18n("Hogs")),
            ` ${t.hogCount}`,
          ),
        ]
    const own = t.owner === s.me
    const remove = own ? iconButton("\u2715", i18n("Remove"), () => act.remove(name)) : null
    // the server keeps the difficulty from ADD_TEAM: a change re-adds the team
    const control = own
      ? difficultyPicker(t.team.difficulty, (d) => {
          const team = saved().find((x) => x.name === name)
          if (!team || team.difficulty === d) {
            return
          }
          team.difficulty = d
          void saveTeams()
          act.remove(name)
          act.add(team)
        })
      : difficultyIcon(t.team.difficulty)
    const info = el("div", { class: "team-info" }, el("strong", {}, name), el("small", {}, t.owner))
    return el(
      "li",
      { class: "room-team" },
      swatch,
      info,
      control,
      el("div", { class: "team-ctl" }, ...controls, remove),
    )
  }
  const refresh = (): void => {
    if (drawn === signature()) {
      return
    }
    drawn = signature()
    const controls = (): HTMLElement[] => [...root.querySelectorAll<HTMLElement>("button, select")]
    const at = controls().indexOf(document.activeElement as HTMLElement)
    list.replaceChildren(...s.teams.map(row))
    if (s.teams.length === 0) {
      list.append(el("li", {}, i18n("No teams yet")))
    }
    const mine = new Set([
      ...s.teams.filter((t) => t.owner === s.me).map((t) => t.team.name),
      ...s.pendingTeams.map((t) => t.name),
    ])
    const taken = new Set(s.teams.map((t) => t.team.name))
    // pending ones count: two adds racing the last free slot would leave the rejected one hidden
    const full = s.teams.length + s.pendingTeams.length >= MAX_ROOM_TEAMS
    // a name already in the room would be rejected by the server: shown, not addable
    const pick = (t: Team): HTMLElement => {
      if (taken.has(t.name)) {
        return el(
          "div",
          { class: "room-team-pick taken" },
          el("strong", {}, t.name),
          el("span", {}, i18n("Name taken")),
        )
      }
      return el(
        "div",
        { class: "room-team-pick" },
        el("strong", {}, t.name),
        difficultyPicker(t.difficulty, (d) => {
          t.difficulty = d
          void saveTeams()
        }),
        button("+", () => full || act.add(t), {
          class: "icon-btn",
          title: i18n("Add"),
          "aria-disabled": String(full),
          "aria-label": `${i18n("Add")}: ${t.name}`,
        }),
      )
    }
    const free = saved().filter((t) => !mine.has(t.name))
    picker.replaceChildren(
      ...(free.length > 0 ? [el("h3", {}, i18n("Add team")), ...free.map(pick)] : []),
    )
    // the focused control was replaced: keep keyboard/gamepad focus at the same place
    if (at >= 0 && !root.contains(document.activeElement)) {
      const now = controls()
      quietFocus(now[Math.min(at, now.length - 1)])
    }
  }
  const root = el(
    "fieldset",
    { class: "room-team-box" },
    el("legend", {}, i18n("Teams")),
    list,
    picker,
    iconButton("\u270E", i18n("Edit teams"), edit),
  )
  refresh()
  return { root, refresh }
}

import { i18n } from "../../data/i18n.ts"
import type { RoomInfo } from "../../net/protocol.ts"
import { actionBar, backButton, button, el } from "../core/dom.ts"
import { chatPanel, type Panel, patchList } from "./chat.ts"
import { type LobbyState, roomInGame, roomLocked } from "./lobbyState.ts"
import { playerIcons } from "./playerIcon.ts"

export interface LobbyActions {
  chat: (text: string) => void
  createRoom: () => void
  joinRoom: (name: string) => void
  back: () => void
}

function roomLabel(r: RoomInfo): string {
  const tags = [roomInGame(r) ? i18n("in game") : "", roomLocked(r) ? i18n("password") : ""]
  const info = [
    r.name,
    i18n("%1 players, %2 teams", r.players, r.teams),
    r.owner,
    r.map,
    r.scheme,
    ...tags,
  ]
  return info.filter(Boolean).join(" · ")
}

/** lobby screen: room list (a room button joins it), player list, lobby chat */
export function lobbyScreen(s: LobbyState, act: LobbyActions): Panel {
  const rooms = el("div", { class: "online-list", "aria-label": i18n("Rooms") })
  const players = el("ul", { class: "online-players", "aria-label": i18n("Players") })
  const status = el("small", {})
  const chat = chatPanel(() => s.lobbyChat, act.chat)
  const refresh = (): void => {
    patchList(
      rooms,
      s.rooms.map((r) => button(roomLabel(r), () => act.joinRoom(r.name))),
    )
    if (s.rooms.length === 0) {
      rooms.replaceChildren(el("p", {}, i18n("No rooms yet")))
    }
    players.replaceChildren(
      ...s.players.map((n) => el("li", {}, ...playerIcons(s, n, false), el("span", {}, n))),
    )
    status.textContent = i18n("%1 players online", s.players.length)
    chat.refresh()
  }
  refresh()
  const root = el(
    "section",
    { class: "menu wide online", "aria-label": i18n("Online lobby") },
    el("h1", {}, i18n("Online lobby")),
    status,
    el(
      "div",
      { class: "online-cols" },
      el("div", {}, rooms, button(i18n("Create room"), act.createRoom, { class: "primary" })),
      players,
    ),
    chat.root,
    actionBar(backButton(act.back)),
  )
  return { root, refresh }
}

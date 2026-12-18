import { i18n } from "../../data/i18n.ts"
import { actionBar, button, el, iconButton } from "../core/dom.ts"
import { chatPanel, type Panel } from "./chat.ts"
import { isMaster, isReady, type LobbyState } from "./lobbyState.ts"
import { playerIcons } from "./playerIcon.ts"

export interface RoomActions {
  chat: (text: string) => void
  leave: () => void
  ready: () => void
  /** host only (Qt kick action in the room player list) */
  kick: (nick: string) => void
  /** master only, needs two teams (Qt setEnabledGameStart) */
  start: () => void
  /** master: setup widgets (refresh no-op), others: config summary */
  config: Panel
  teams: Panel
}

const kickButton = (nick: string, kick: () => void): HTMLButtonElement => {
  const b = iconButton("", i18n("Kick %1", nick), kick)
  b.append(el("img", { src: "data/Frontend/kick.png", alt: "" }))
  return b
}

/** room screen: game config | teams, members, chat; Leave, Ready, Start (master) */
export function roomScreen(s: LobbyState, act: RoomActions): Panel {
  const title = el("h1", {})
  const members = el("ul", { class: "online-players", "aria-label": i18n("Members") })
  const chat = chatPanel(() => s.roomChat, act.chat)
  // toggle: pressed = ready (Qt shows a state icon on the button)
  const ready = button(i18n("Ready"), act.ready, { class: "toggle" })
  const start = button(i18n("Start"), () => s.teams.length < 2 || act.start(), {
    class: "primary",
  })
  const refresh = (): void => {
    title.textContent = s.room?.name ?? ""
    const host = isMaster(s, s.me)
    members.replaceChildren(
      ...(s.room?.members ?? []).map((n) =>
        el(
          "li",
          {},
          ...playerIcons(s, n, true),
          el("span", {}, n),
          host && n !== s.me && kickButton(n, () => act.kick(n)),
        ),
      ),
    )
    ready.setAttribute("aria-pressed", String(isReady(s, s.me)))
    ready.textContent = isReady(s, s.me) ? `\u2713 ${i18n("Ready")}` : i18n("Ready")
    start.hidden = !isMaster(s, s.me)
    start.setAttribute("aria-disabled", String(s.teams.length < 2))
    chat.refresh()
    act.config.refresh()
    act.teams.refresh()
  }
  refresh()
  const root = el(
    "section",
    { class: "menu wide online room", "aria-label": i18n("Room") },
    title,
    el(
      "div",
      { class: "room-cols" },
      act.config.root,
      el(
        "div",
        { class: "room-side" },
        act.teams.root,
        el("fieldset", { class: "room-players" }, el("legend", {}, i18n("Players")), members),
        el("fieldset", { class: "room-chat" }, el("legend", {}, i18n("Chat")), chat.root),
      ),
    ),
    actionBar(button(i18n("Leave room"), act.leave), ready, start),
  )
  return { root, refresh }
}

// Player state icons like Qt PlayersListModel::updateIcon: a status icon (in a room: in game,
// ready lamp on/off; in the lobby: Flake = not in a room) and a role icon (server admin, room
// master or hedgehog, "contributor" variant, gray when unregistered).

import { i18n } from "../../data/i18n.ts"
import { el } from "../core/dom.ts"
import type { LobbyState } from "./lobbyState.ts"

const FRONT = "data/Frontend"

const img = (path: string, alt: string): HTMLElement =>
  el("img", { class: "player-icon", src: `${FRONT}/${path}.png`, alt, title: alt })

function roomStatus(f: ReadonlySet<string>): HTMLElement {
  if (f.has("g")) {
    return img("chat/ingame", i18n("in game"))
  }
  return f.has("r") ? img("chat/lamp", i18n("ready")) : img("chat/lamp_off", i18n("not ready"))
}

function role(f: ReadonlySet<string>): string {
  if (f.has("a")) {
    return "serveradmin"
  }
  return (f.has("h") ? "roomadmin" : "hedgehog") + (f.has("c") ? "contributor" : "")
}

/** status + role icons of `nick`; `inRoom`: the room member list, else the lobby player list */
export function playerIcons(s: LobbyState, nick: string, inRoom: boolean): HTMLElement[] {
  const f = s.flags.get(nick) ?? new Set<string>()
  const status = inRoom ? roomStatus(f) : !f.has("i") && img("Flake", i18n("in lobby"))
  const name = role(f) + (f.has("u") ? "" : "_gray")
  const roleIcon = img(`chat/${name}`, f.has("h") && inRoom ? i18n("host") : "")
  // empty slot keeps the names aligned (Qt: fixed 24×16 icon)
  return [status || el("span", { class: "player-icon" }), roleIcon]
}

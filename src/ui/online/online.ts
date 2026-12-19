// Online play flow: nick prompt → connect → lobby ↔ room, status/error screens (UI over src/net/client.ts).

import { engineConfig, type GameSetup } from "../../data/gameConfig.ts"
import { i18n } from "../../data/i18n.ts"
import { netGameSetup, teamInfo } from "../../data/netTeams.ts"
import { saveSettings, settings } from "../../data/settings.ts"
import { NetClient } from "../../net/client.ts"
import { cfgMessage } from "../../net/protocol.ts"
import { actionBar, backButton, button, clearUi, el, input, show } from "../core/dom.ts"
import { quietFocus } from "../core/menuAudio.ts"
import { state as ui } from "../core/state.ts"
import { openAlert, openConfirm } from "../overlays/dialog.ts"
import type { Panel } from "./chat.ts"
import { lobbyScreen } from "./lobby.ts"
import {
  allReady,
  createLobby,
  dropTeam,
  isMaster,
  type LobbyState,
  leaveRoomState,
  pushChat,
  reduce,
  requestTeam,
  setTeamColor,
  setTeamHogs,
} from "./lobbyState.ts"
import { createNetLink, type GameLink } from "./netLink.ts"
import { roomScreen } from "./room.ts"
import { configSummary, createConfigSync, masterConfig, roomConfig } from "./roomConfig.ts"
import { editTeams, type TeamActions, teamsPanel } from "./roomTeams.ts"
import { serverUrl } from "./serverUrl.ts"

const MAX_NAME = 40

/** one text field + OK/Back screen (nick, room name); Enter confirms */
interface Prompt {
  title: string
  hint: string
  initial: string
  onOk: (value: string) => void
  onBack: () => void
}

function promptScreen({ title, hint, initial, onOk, onBack }: Prompt): void {
  let value = initial
  const ok = (): void => {
    const v = value.trim()
    if (v) {
      onOk(v)
    }
  }
  show(
    el(
      "section",
      { class: "menu", "aria-label": title },
      el("h1", {}, title),
      hint ? el("p", { role: "alert" }, hint) : null,
      input(
        title,
        value,
        (v) => {
          value = v
        },
        {
          maxlength: MAX_NAME,
          onkeydown: (e) => {
            if ((e as KeyboardEvent).key === "Enter") {
              e.preventDefault() // else the Enter press also clicks the next screen's focused button
              ok()
            }
          },
        },
      ),
      actionBar(backButton(onBack), button(i18n("OK"), ok, { class: "primary" })),
    ),
  )
  quietFocus(document.querySelector<HTMLInputElement>("#ui input"))
}

/** own team edits: local state first (the server does not echo them to the sender), then send */
function teamActions(lobby: LobbyState, client: NetClient, redraw: () => void): TeamActions {
  return {
    add: (team) => {
      requestTeam(lobby, team)
      client.send({ type: "AddTeam", args: [teamInfo(team, 0)] })
      redraw()
    },
    remove: (name) => {
      dropTeam(lobby, name)
      client.send({ type: "RemoveTeam", args: [name] })
      redraw()
    },
    color: (name, color) => {
      setTeamColor(lobby, name, color)
      client.send({ type: "SetTeamColor", args: [name, color] })
    },
    hogs: (name, n) => {
      setTeamHogs(lobby, name, n)
      client.send({ type: "SetHedgehogsNumber", args: [name, n] })
    },
  }
}

/** HWForm::startGame: asks when not all players are ready */
function startGame(lobby: LobbyState, client: NetClient): void {
  const go = (): void => client.send({ type: "StartGame", args: [] })
  if (allReady(lobby)) {
    go()
  } else {
    openConfirm(
      {
        title: i18n("Not all players are ready"),
        text: i18n("Are you sure you want to start this game?"),
      },
      go,
    )
  }
}

type StartGame = (setup: GameSetup) => Promise<void>

/** RUN_GAME: start the game scene with the room setup; done = the scene is gone (stats closed, left) */
function runGame(o: {
  lobby: LobbyState
  client: NetClient
  onStart: StartGame
  done: (alert?: string) => void
}): GameLink {
  const setup = netGameSetup(roomConfig(o.lobby.config).setup, o.lobby.teams, o.client.nick)
  ;(globalThis as { __netSetup?: string[] }).__netSetup = engineConfig(setup)
  const game = createNetLink(o.client, o.done)
  show(el("p", { class: "menu", role: "status" }, i18n("Generating map…")))
  o.onStart({ ...setup, net: game.link }).then(clearUi, (e: unknown) => {
    game.link.finished()
    game.link.done(i18n("Map failed: %1", String(e)))
  })
  return game
}

function statusScreen(text: string, onBack: () => void, label = i18n("Back")): void {
  show(
    el(
      "section",
      { class: "menu", "aria-label": i18n("Online game") },
      el("h1", {}, i18n("Online game")),
      el("p", { role: "status" }, text),
      actionBar(button(label, onBack)),
    ),
  )
}

/** main menu entry: asks for the nick, then runs the session until the user goes back */
export function showOnline(onBack: () => void, onStart: StartGame): void {
  promptNick("", onBack, (nick) => startSession(nick, onBack, onStart))
}

function promptNick(hint: string, onBack: () => void, onNick: (nick: string) => void): void {
  promptScreen({
    title: i18n("Nick"),
    hint,
    initial: settings.onlineNick,
    onOk: (nick) => {
      settings.onlineNick = nick
      void saveSettings()
      onNick(nick)
    },
    onBack,
  })
}

function startSession(nick: string, onBack: () => void, onStart: StartGame): void {
  const client = new NetClient({ url: serverUrl(globalThis.location.search), nick })
  const lobby = createLobby(nick)
  let panel: Panel | null = null
  let countdown: ReturnType<typeof setInterval> | undefined
  let ended = false
  /** master state the room screen was drawn for; null = not in a room */
  let drawnMaster: boolean | null = null
  /** full config sent since getting the room master flag */
  let configSent = false
  /** this client created the room: its setup is the room config (else adopt on master transfer) */
  let createdRoom = false
  /** running net game; the session screens stay hidden until its scene is gone */
  let game: GameLink | null = null
  const syncConfig = createConfigSync(lobby.config, ([name, values]) => {
    const m = cfgMessage(name, values)
    if (m) {
      client.send(m)
    }
  })
  const end = (): void => {
    ended = true
    clearInterval(countdown)
    client.disconnect()
    onBack()
  }
  const showPanel = (p: Panel): void => {
    panel = p
    show(p.root)
  }
  // the server does not echo own chat (HWNewNet::chatLineToLobby echoes locally)
  const chat = (text: string): void => {
    client.send({ type: "Chat", args: [text] })
    pushChat(lobby.room ? lobby.roomChat : lobby.lobbyChat, { nick: client.nick, text })
    panel?.refresh()
  }
  const renderLobby = (): void => {
    showPanel(
      lobbyScreen(lobby, {
        chat,
        back: end,
        createRoom: () =>
          promptScreen({
            title: i18n("Room name"),
            hint: "",
            initial: `${client.nick}'s room`,
            onOk: (name) => {
              lobby.pendingRoom = name
              createdRoom = true
              client.send({ type: "CreateRoom", args: [name, null] })
              renderLobby()
            },
            onBack: renderLobby,
          }),
        joinRoom: (name) => {
          lobby.pendingRoom = name
          createdRoom = false
          client.send({ type: "JoinRoom", args: [name, null] })
        },
      }),
    )
  }
  const renderRoom = (): void => {
    drawnMaster = isMaster(lobby, client.nick)
    if (drawnMaster && !configSent) {
      configSent = true
      syncConfig(createdRoom || lobby.config.size === 0 ? "all" : "adopt")
    }
    configSent = drawnMaster
    const config = drawnMaster
      ? { root: masterConfig(() => syncConfig("changed"), renderRoom), refresh: () => undefined }
      : configSummary(lobby.config)
    const redraw = (): void => panel?.refresh()
    const actions = teamActions(lobby, client, redraw)
    showPanel(
      roomScreen(lobby, {
        chat,
        config,
        teams: teamsPanel(
          lobby,
          () => ui.teams,
          actions,
          () => editTeams(lobby, actions, renderRoom),
        ),
        leave: leaveRoom,
        ready: () => client.send({ type: "ToggleReady", args: [] }),
        kick: (player) =>
          openConfirm({ title: i18n("Kick %1?", player), ok: i18n("Kick") }, () =>
            client.send({ type: "Kick", args: [player] }),
          ),
        start: () => startGame(lobby, client),
      }),
    )
  }
  function leaveRoom(): void {
    leaveRoomState(lobby)
    client.leaveRoom()
  }
  // the server keeps only sent config (fullNetConfig on getting the room); master change swaps the panel
  const onRoomMessage = (): void => {
    if (game) {
      return
    }
    const master = isMaster(lobby, client.nick)
    if (!lobby.room || client.state !== "room") {
      drawnMaster = null
      configSent = false
    } else if (master !== drawnMaster) {
      renderRoom()
    }
  }
  const gameDone = (alert?: string): void => {
    game = null
    drawnMaster = null
    configSent = false
    if (client.state === "disconnected") {
      statusScreen(i18n("Disconnected"), end, i18n("Back to menu"))
    } else if (client.state === "game") {
      // left early: the round runs on for the others until ROUND_FINISHED; RunGame would restart it
      renderRoom()
    } else {
      renderState(client.state)
    }
    if (alert) {
      openAlert(alert)
    }
  }
  const renderState = (state: typeof client.state): void => {
    if (game) {
      // ROUND_FINISHED (→ room) keeps the stats page; kicked or disconnected ends the game
      if (state !== "room" && state !== "game") {
        game.kill()
      }
      return
    }
    clearInterval(countdown)
    panel = null
    if (state === "lobby") {
      renderLobby()
    } else if (state === "room") {
      renderRoom()
    } else if (state === "game") {
      game = runGame({ lobby, client, onStart, done: gameDone })
    } else if (state !== "disconnected") {
      statusScreen(i18n("Connecting…"), end, i18n("Cancel"))
    }
  }
  client.on("state", renderState)
  client.on("message", (m) => {
    reduce(lobby, m)
    onRoomMessage()
    panel?.refresh()
    if (m.type === "Kicked") {
      // after the lobby redraw: show() would wipe the dialog
      setTimeout(() => openAlert(i18n("You were kicked from the room")))
    }
  })
  const renick = (n: string): void => {
    lobby.me = n
    client.setNick(n)
  }
  client.on("nickTaken", () => {
    promptNick(i18n("Nick already in use, choose another"), end, (n) => renick(n))
  })
  client.on("askPassword", () => {
    promptNick(i18n("This nick is registered, choose another"), end, (n) => renick(n))
  })
  client.on("disconnected", ({ reason, reconnectMs }) => {
    clearInterval(countdown)
    game?.kill()
    if (ended || game) {
      return
    }
    if (reconnectMs === null) {
      statusScreen(i18n("Disconnected: %1", reason), end, i18n("Back to menu"))
      return
    }
    let left = Math.ceil(reconnectMs / 1000)
    const draw = (): void =>
      statusScreen(i18n("Connection lost, reconnecting in %1 s", left), end, i18n("Cancel"))
    draw()
    countdown = setInterval(() => {
      left = Math.max(0, left - 1)
      draw()
    }, 1000)
  })
  statusScreen(i18n("Connecting…"), end, i18n("Cancel"))
  client.connect()
}

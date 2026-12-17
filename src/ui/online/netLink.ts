// NetLink of one online game: engine messages ↔ EM (newnetclient.cpp SendNet / EM → HWGame::FromNet).
import type { NetLink } from "../../data/gameConfig.ts"
import type { NetClient } from "../../net/client.ts"
import { emDecode, emPayload } from "../../net/relay.ts"

export interface GameLink {
  link: NetLink
  /** session ended the game (kicked, disconnected): stop the scene, it then calls done */
  kill: () => void
}

export function createNetLink(client: NetClient, done: (alert?: string) => void): GameLink {
  let receive: ((data: string) => void) | null = null
  let kill: (() => void) | null = null
  let killed = false
  /** EM that arrived while the map was still generating */
  let pending = ""
  let finished = false
  const off = client.on("message", (m) => {
    if (m.type !== "ForwardEngineMessage") {
      return
    }
    const data = emDecode(m.args[0])
    if (receive) {
      receive(data)
    } else {
      pending += data
    }
  })
  const link: NetLink = {
    nick: client.nick,
    send: (msgs) => {
      const em = emPayload(msgs)
      if (em) {
        client.send({ type: "EngineMessage", args: [em] })
      }
    },
    attach: (fn, onKill) => {
      receive = fn
      kill = onKill
      fn(pending)
      pending = ""
      if (killed) {
        onKill()
      }
      return () => {
        receive = null
        kill = null
      }
    },
    finished: () => {
      if (!finished) {
        finished = true
        client.send({ type: "RoundFinished", args: [] })
      }
    },
    done: (alert) => {
      off()
      done(alert)
    },
  }
  return {
    link,
    kill: () => {
      killed = true
      kill?.()
    },
  }
}

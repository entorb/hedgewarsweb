// Online game host loop (uGame.pas DoGameTick, gmtNet) + engine relay: local turns run at real time,
// remote turns catch up on a backlog; a worker clock keeps a hidden tab relaying (rAF stops there).
import type { NetLink } from "../data/gameConfig.ts"
import { i18n } from "../data/i18n.ts"
import { onEngineEvent } from "../engine/events.ts"
import { netFrame, netTick } from "../engine/game.ts"
import { ipcReceive, ipcState } from "../engine/ipc.ts"
import { vars } from "../engine/variables.ts"
import { hasFinished } from "../net/relay.ts"

/** longest stretch of real time one step makes up (a stalled tab must not freeze the page) */
const MAX_OWED_MS = 10_000
/** ticks per step beyond real time while a remote turn has queued messages */
const CATCH_UP_TICKS = 1000
const HIDDEN_STEP_MS = 50

export interface NetDriver {
  /** one host frame: read, tick, send */
  step: () => void
  dispose: () => void
}

const mayTick = (n: number, delta: number): boolean =>
  vars.CurrentTeam?.ExtDriven ? n < delta + CATCH_UP_TICKS : n < delta

/** call after startGame(); leave = stop the scene (alert: why) */
export function createNetDriver(net: NetLink, leave: (alert?: string) => void): NetDriver {
  ipcState.UserNick = net.nick
  let out: string[] = []
  let last = performance.now()
  let owed = 0
  let dead = false
  const flush = (): void => {
    if (out.length === 0) return
    const msgs = out
    out = []
    net.send(msgs)
    if (hasFinished(msgs)) net.finished()
  }
  const offEvents = onEngineEvent((e) => {
    if (e.type === "ipc") {
      out.push(e.msg)
    } else if (e.type === "desync" && !dead) {
      // uIO.pas checksum mismatch → OutError: the engine stops, HWForm sends ROUNDFINISHED
      dead = true
      net.finished()
      leave(i18n("Desync: %1", e.reason))
    }
  })
  const step = (): void => {
    if (dead) return
    const now = performance.now()
    const delta = Math.min(now - last, MAX_OWED_MS)
    last = now
    netFrame(Math.round(delta))
    owed = Math.min(owed + delta, MAX_OWED_MS)
    let n = 0
    while (n + 1 <= owed && mayTick(n, delta) && netTick()) n++
    owed -= n
    // a local turn never runs ahead of real time on an old backlog
    if (!vars.CurrentTeam?.ExtDriven) owed = Math.min(owed, 1)
    flush()
  }
  const detach = net.attach(ipcReceive, () => {
    dead = true
    leave()
  })
  const clock = new Worker(new URL("../workers/netClock.worker.ts", import.meta.url), {
    type: "module",
  })
  clock.onmessage = (): void => {
    if (document.hidden) step()
  }
  clock.postMessage(HIDDEN_STEP_MS)
  return {
    step,
    dispose: () => {
      dead = true
      clock.terminate()
      offEvents()
      detach()
    },
  }
}

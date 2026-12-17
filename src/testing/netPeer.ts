// One net-game peer for the two-engine loopback test (engine/__tests__/net.loopback.test.ts): engine state
// is module singletons, so each peer runs in its own worker. Plain Node loads the .ts imports.
import { type MessagePort, parentPort, receiveMessageOnPort, workerData } from "node:worker_threads"
import { onEngineEvent } from "../engine/events.ts"
import { applyConfig, initEngine, netFrame, netTick, startGame } from "../engine/game.ts"
import { ipcReceive } from "../engine/ipc.ts"
import { GenMap } from "../engine/land/genMap.ts"
import { SetRandomSeed } from "../engine/random.ts"
import { TGameState } from "../engine/types.ts"
import { vars } from "../engine/variables.ts"
import { loadTheme } from "./land.ts"
import { digestLine } from "./replay.ts"
import { loadPlacementSprites } from "./sprites.ts"

const { config, inPort, outPort, frame, mangleN } = workerData as {
  config: string[]
  /** desync test: corrupt the checksum of every sent 'N' */
  mangleN?: boolean
  inPort: MessagePort
  outPort: MessagePort
  frame: number
}
initEngine()
applyConfig(config)
SetRandomSeed(vars.cSeed, true)
GenMap(loadTheme(vars.Theme))
loadPlacementSprites()
startGame()
const lines: string[] = []
const desyncs: string[] = []
let out = ""
let lagFrames = 0
onEngineEvent((e) => {
  if (e.type === "turnStart") lines.push(digestLine())
  else if (e.type === "ipc")
    out +=
      mangleN && e.msg.length === 8 && e.msg[1] === "N"
        ? `${e.msg.slice(0, 5)}~${e.msg.slice(6)}`
        : e.msg
  else if (e.type === "desync") desyncs.push(e.reason)
})
const nap = new Int32Array(new SharedArrayBuffer(4))
// host loop as uGame.DoGameTick: frame = simulated ms per frame, ticks stop early on isInLag
while (vars.GameState === TGameState.gsGame) {
  for (let m = receiveMessageOnPort(inPort); m; m = receiveMessageOnPort(inPort))
    ipcReceive(m.message)
  netFrame(frame)
  let n = 0
  while (n < frame && netTick()) n++
  if (out) outPort.postMessage(out)
  out = ""
  if (n < frame) {
    lagFrames++
    Atomics.wait(nap, 0, 0, 1)
  }
}
parentPort?.postMessage({ lines, desyncs, ticks: vars.GameTicks, lagFrames })

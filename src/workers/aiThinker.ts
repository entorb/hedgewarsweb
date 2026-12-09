// Main-thread side of the AI worker: Thinker that posts a snapshot and hands back the reply.
// stop() terminates a running think (Pascal: StopThinking); the next start spawns a new worker.
import { type Thinker, type ThinkResult, thinkBudget } from "../engine/ai/ai.ts"
import { makeSnapshot, setAIMemory } from "../engine/ai/snapshot.ts"
import { landState } from "../engine/land/land.ts"
import type { ThinkReply, ThinkRequest } from "./ai.worker.ts"

// Land (16 MB) is copied in this many tasks: one memcpy took up to 35 ms on a busy main thread.
// Gears are snapshot at start, Land a few frames later (Pascal's think thread reads live Land too).
const LAND_CHUNKS = 16

export function createWorkerThinker(): Thinker {
  let worker: Worker | null = null
  let id = 0
  let done: ((r: ThinkResult | null) => void) | null = null
  // the last snapshot's Land buffer, handed back by the worker for reuse
  let landBuf: ThinkReply["land"] | undefined
  const spawn = (): Worker => {
    const w = new Worker(new URL("./ai.worker.ts", import.meta.url), { type: "module" })
    w.onmessage = (e: MessageEvent<ThinkReply>) => {
      landBuf = e.data.land
      if (e.data.id !== id || !done) return
      const cb = done
      done = null
      setAIMemory(e.data.ai)
      cb(e.data.result)
    }
    w.onerror = (e) => {
      console.error("AI worker", e.message)
      // drop the broken worker; a pending think times out in ProcessBot and the next start respawns
      w.terminate()
      if (worker === w) worker = null
    }
    return w
  }
  const copyLand = (req: ThinkRequest, part: number, t0: number): void => {
    const src = landState.Land
    const dst = req.snap.land.Land
    // stopped, superseded or a new map meanwhile: drop it (FreeActionsList/ProcessBot handle the rest)
    if (req.id !== id || !done || !worker || src.length !== dst.length) return
    const n = Math.ceil(src.length / LAND_CHUNKS)
    dst.set(src.subarray(part * n, (part + 1) * n), part * n)
    if (part + 1 < LAND_CHUNKS) {
      setTimeout(() => copyLand(req, part + 1, t0), 0)
      return
    }
    req.budget = Math.max(0, thinkBudget() - (performance.now() - t0))
    worker.postMessage(req, [dst.buffer])
  }
  return {
    start(Me, cb) {
      done = cb
      worker ??= spawn()
      const len = landState.Land.length
      const buf = landBuf?.length === len ? landBuf : new Uint16Array(len)
      landBuf = undefined
      const req: ThinkRequest = { id: ++id, snap: makeSnapshot(Me, buf), budget: 0 }
      const t0 = performance.now()
      setTimeout(() => copyLand(req, 0, t0), 0)
    },
    stop() {
      if (!done) return
      done = null
      worker?.terminate()
      worker = null
    },
  }
}

// AI think thread (uAI.pas Think in an SDL thread): rebuilds the engine state from the snapshot
// in this worker's own engine module instances and answers with the action list.
import { BeginThink, type ThinkResult } from "../engine/ai/ai.ts"
import {
  type AIMemory,
  type AISnapshot,
  applySnapshot,
  getAIMemory,
} from "../engine/ai/snapshot.ts"

export interface ThinkRequest {
  id: number
  snap: AISnapshot
  budget: number // ms until the think returns its best so far (thinkBudget)
}
export interface ThinkReply {
  id: number
  result: ThinkResult | null
  ai: AIMemory
  land: AISnapshot["land"]["Land"] // the snapshot's Land buffer, handed back for reuse
}

globalThis.onmessage = (e: MessageEvent<ThinkRequest> /* NOSONAR */): void => {
  const end = performance.now() + e.data.budget
  const Me = applySnapshot(e.data.snap)
  const result = BeginThink(Me, () => performance.now() > end)
  const land = e.data.snap.land.Land
  const reply: ThinkReply = { id: e.data.id, result, ai: getAIMemory(), land }
  globalThis.postMessage(reply, { transfer: [land.buffer] })
}

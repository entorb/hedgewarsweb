// Engine → view events (sound, captions, land changes). The engine never reads anything back.
import type { TAmmo } from "./ammoz.ts"
import type { TGear, THedgehog } from "./gears/gear.ts"
import type { LandRect } from "./land/graphics.ts"
import type { GameStats } from "./stats.ts"
import type { TSound } from "./types.ts"

export type EngineEvent =
  | { type: "sound"; snd: TSound; voicepack?: string; gear?: TGear }
  | { type: "landChanged"; rect: LandRect }
  | { type: "turnStart"; hogUid: number }
  | { type: "caption"; text: string }
  | { type: "ammo"; hog: THedgehog; ammo: TAmmo }
  | { type: "gameStats"; stats: GameStats }

// one entry per registration: the same function registered twice is removed independently
const listeners = new Set<{ fn: (e: EngineEvent) => void }>()

export function onEngineEvent(fn: (e: EngineEvent) => void): () => void {
  const reg = { fn }
  listeners.add(reg)
  return () => {
    listeners.delete(reg)
  }
}

// snapshot: (un)subscribing during dispatch affects the next event only; a throwing view
// listener must not abort the engine tick that emitted the event
export function emit(e: EngineEvent): void {
  for (const { fn } of [...listeners] /* NOSONAR */) {
    try {
      fn(e)
    } catch (err) {
      console.error(err)
    }
  }
}

// uSound.pas PlaySound / PlaySoundV: audio is render-only, so only an event is emitted
export function PlaySound(snd: TSound, voicepack?: string): void {
  emit(voicepack === undefined ? { type: "sound", snd } : { type: "sound", snd, voicepack })
}

// Pascal System.random for unsynced effects (sounds, visual gears): never feeds game state
let visualSeed = 0x25_45_f4_91
export function visualRandom(n: number): number {
  visualSeed ^= visualSeed << 13
  visualSeed ^= visualSeed >>> 17
  visualSeed ^= visualSeed << 5
  return (visualSeed >>> 0) % n
}

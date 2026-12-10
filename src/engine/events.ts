// Engine → view events (sound, captions, land changes). The engine never reads anything back.
import type { TAmmo } from "./ammoz.ts"
import type { TGear, THedgehog } from "./gears/gear.ts"
import type { LandRect } from "./land/graphics.ts"
import type { GameStats } from "./stats.ts"
import type { TSound } from "./types.ts"

export type EngineEvent =
  | {
      type: "sound"
      snd: TSound
      voicepack?: string
      queued?: true // AddVoice: view plays it after the previous voice line
      gear?: TGear
      // played instead when this sound's file is missing (uSound.pas AddVoice isFallback)
      fallback?: { snd: TSound; voicepack?: string }
    }
  | { type: "loopSound"; snd: TSound; chan: number; fadems: number }
  | { type: "stopSound"; snd: TSound }
  | { type: "stopChan"; chan: number; fadems: number }
  | { type: "pauseMusic" }
  | { type: "resumeMusic" }
  | { type: "shakeCamera"; amount: number }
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

// uSound.pas AddVoice: queued voice line
export const AddVoice = (snd: TSound, voicepack?: string): void =>
  emit({ type: "sound", snd, voicepack, queued: true })

// uSound.pas PauseMusic/ResumeMusic (the view pauses the theme music track)
export const PauseMusic = (): void => emit({ type: "pauseMusic" })
export const ResumeMusic = (): void => emit({ type: "resumeMusic" })
// uSound.pas PlayMusicSound / StopMusicSound: a sound that replaces the music while it plays
export function PlayMusicSound(snd: TSound): void {
  PauseMusic()
  PlaySound(snd)
}
export function StopMusicSound(snd: TSound): void {
  StopSound(snd)
  ResumeMusic()
}
// uWorld.pas ShakeCamera (view side: random offset of up to amount * zoom / 2 px, skipped while targeting)
export const ShakeCamera = (amount: number): void => emit({ type: "shakeCamera", amount })

// view-side channel handle; ids never feed game state
let nextChan = 0

// uSound.pas LoopSound: returns the channel for StopSoundChan
export function LoopSound(snd: TSound, fadems = 0): number {
  const chan = nextChan++
  emit({ type: "loopSound", snd, chan, fadems })
  return chan
}

// uSound.pas StopSoundChan (chn < 0 is a no-op like Pascal)
export function StopSoundChan(chan: number, fadems = 0): void {
  if (chan >= 0) emit({ type: "stopChan", chan, fadems })
}

export function StopSound(snd: TSound): void {
  emit({ type: "stopSound", snd })
}

// Pascal System.random for unsynced effects (sounds, visual gears): never feeds game state
let visualSeed = 0x25_45_f4_91
export function visualRandom(n: number): number {
  visualSeed ^= visualSeed << 13
  visualSeed ^= visualSeed >>> 17
  visualSeed ^= visualSeed << 5
  return (visualSeed >>> 0) % n
}

// Sound view: engine "sound" events → Phaser audio (uSound.pas PlaySound, voicepacks, theme music).
// Files load on first use; the very first play of a sound waits for its download.
import type { Scene } from "phaser"
import { type EngineEvent, onEngineEvent } from "../engine/events.ts"
import type { TSound } from "../engine/types.ts"
import { state } from "../ui/state.ts"
import { type SoundPath, Soundz } from "./sounds.ts"

const S = "data/Sounds"

function dir(p: SoundPath, theme: string, voicepack: string): string {
  switch (p) {
    case "Sounds":
      return S
    case "Voices":
      return `${S}/voices/${voicepack}`
    case "DefaultVoice":
      return `${S}/voices/Default`
    case "CurrTheme":
      return `data/Themes/${theme}`
    default:
      return ""
  }
}

export function soundUrl(snd: TSound, theme: string, voicepack: string, useAlt = false): string {
  const d = Soundz[snd]
  if (!d || d.file === "") return ""
  const p = useAlt ? d.alt : d.path
  return p === "None" ? "" : `${dir(p, theme, voicepack)}/${d.file}`
}

type Start = (url: string) => void

// runs `start(url)` once the file is cached; falls back to retryUrl, else onMissing.
// A request for a file that is already loading joins that load: each caller keeps its own callbacks.
function whenLoaded(
  scene: Scene,
  url: string,
  retryUrl: string,
  start: Start,
  onMissing?: () => void,
): void {
  if (scene.cache.audio.exists(url)) {
    start(url)
    return
  }
  const joining = queued(scene, url)
  const onLoaded = (): void => {
    scene.load.off("loaderror", onError)
    start(url)
  }
  const onError = (file: Phaser.Loader.File): void => {
    if (file.key !== url) return
    scene.load.off("loaderror", onError)
    scene.load.off(`filecomplete-audio-${url}`, onLoaded)
    // the loader is still busy when loaderror fires: retry once this load is complete
    if (retryUrl)
      scene.load.once("complete", () => whenLoaded(scene, retryUrl, "", start, onMissing))
    else onMissing?.()
  }
  scene.load.on("loaderror", onError)
  scene.load.once(`filecomplete-audio-${url}`, onLoaded)
  if (joining) return
  scene.load.audio(url, url)
  scene.load.start()
}

// live sounds by TSound (StopSound) and loop channel (StopSoundChan); music for live volume
const bySnd = new Map<TSound, Set<Phaser.Sound.BaseSound>>()
const chans = new Map<number, Phaser.Sound.BaseSound>()
const stoppedEarly = new Set<number>() // StopSoundChan arrived before the file finished loading
// per-sound fade factor (0..1): the volume is factor * master, so slider changes stay live during a fade
const fades = new WeakMap<Phaser.Sound.BaseSound, number>()
// bumped by StopSound: requests still waiting for their file for that sound are dropped
const generation = new Map<TSound, number>()
let musicTrack: Phaser.Sound.BaseSound | undefined
let musicPaused = false // requested pause state, kept for a track that loads later

const masterVolume = (): number => state.settings.volume / 100
const setVolume = (s: Phaser.Sound.BaseSound, v: number): void => {
  ;(s as Phaser.Sound.WebAudioSound).volume = v
}
const applyFade = (s: Phaser.Sound.BaseSound): void =>
  setVolume(s, (fades.get(s) ?? 1) * masterVolume())
const genOf = (snd: TSound): number => generation.get(snd) ?? 0

// settings/pause menu volume slider: applies to running loops and music immediately
export function applyVolume(): void {
  for (const s of chans.values()) applyFade(s)
  if (musicTrack) setVolume(musicTrack, masterVolume() * 0.5)
}

function track(snd: TSound, s: Phaser.Sound.BaseSound): void {
  const set = bySnd.get(snd) ?? new Set()
  set.add(s)
  bySnd.set(snd, set)
  s.once("complete", () => release(snd, s))
  s.once("destroy", () => release(snd, s))
}

function release(snd: TSound, s: Phaser.Sound.BaseSound): void {
  bySnd.get(snd)?.delete(s)
  for (const [c, v] of chans) if (v === s) chans.delete(c)
}

// tweens the fade factor from `from` to `to`; the volume follows it times the master volume
function fade(
  scene: Scene,
  s: Phaser.Sound.BaseSound,
  from: number,
  to: number,
  ms: number,
): Promise<void> {
  return new Promise((resolve) => {
    const f = { v: from }
    const set = (): void => {
      fades.set(s, f.v)
      applyFade(s)
    }
    if (ms <= 0) {
      f.v = to
      set()
      resolve()
      return
    }
    set()
    scene.tweens.add({
      targets: f,
      v: to,
      duration: ms,
      onUpdate: set,
      onComplete: () => resolve(),
    })
  })
}

function stopSound(s: Phaser.Sound.BaseSound): void {
  s.stop()
  s.destroy()
}

// StopSound: active instances stop, and requests still waiting for their file are dropped
function stopSnd(snd: TSound): void {
  generation.set(snd, genOf(snd) + 1)
  for (const s of [...(bySnd.get(snd) ?? [])]) stopSound(s) // NOSONAR
}

function playOnce(
  scene: Scene,
  e: Extract<EngineEvent, { type: "sound" }>,
  theme: string,
  vp: string,
): void {
  const url = soundUrl(e.snd, theme, vp)
  const fb = e.fallback
  const gen = genOf(e.snd)
  const live = (): boolean => genOf(e.snd) === gen
  const onMissing = fb
    ? () => {
        if (live()) playOnce(scene, { type: "sound", ...fb }, theme, fb.voicepack ?? vp)
      }
    : undefined
  const start: Start = (u) => {
    if (!live()) return
    const s = scene.sound.add(u, { volume: masterVolume() })
    track(e.snd, s)
    s.once("complete", () => s.destroy())
    s.play()
  }
  if (url) whenLoaded(scene, url, soundUrl(e.snd, theme, vp, true), start, onMissing)
  else onMissing?.()
}

function startLoop(
  scene: Scene,
  e: Extract<EngineEvent, { type: "loopSound" }>,
  theme: string,
): void {
  const url = soundUrl(e.snd, theme, "Default")
  if (!url) return
  whenLoaded(scene, url, soundUrl(e.snd, theme, "Default", true), (u) => {
    if (stoppedEarly.delete(e.chan)) return
    const s = scene.sound.add(u, { loop: true, volume: masterVolume() })
    chans.set(e.chan, s)
    track(e.snd, s)
    s.play()
    void fade(scene, s, 0, 1, e.fadems)
  })
}

function stopChan(scene: Scene, chan: number, fadems: number): void {
  const s = chans.get(chan)
  if (!s) {
    stoppedEarly.add(chan)
    return
  }
  chans.delete(chan)
  void fade(scene, s, 1, 0, fadems).then(() => stopSound(s))
}

function queued(scene: Scene, key: string): boolean {
  const { list, inflight, queue } = scene.load
  return [list, inflight, queue].some((s) => [...s].some((f) => f.key === key))
}

// uSound.pas PauseMusic/ResumeMusic
function pauseMusic(pause: boolean): void {
  musicPaused = pause
  if (pause) musicTrack?.pause()
  else musicTrack?.resume()
}

// returns the unsubscribe function
function onEvent(e: EngineEvent, scene: Scene, theme: string, defaultVoice: string): void {
  if (e.type === "pauseMusic" || e.type === "resumeMusic") {
    pauseMusic(e.type === "pauseMusic")
    return
  }
  if (!state.settings.sound) return
  if (e.type === "sound") playOnce(scene, e, theme, e.voicepack ?? defaultVoice)
  else if (e.type === "loopSound") startLoop(scene, e, theme)
  else if (e.type === "stopChan") stopChan(scene, e.chan, e.fadems)
  else if (e.type === "stopSound") stopSnd(e.snd)
}

export function attachSound(scene: Scene, theme: string, defaultVoice = "Default"): () => void {
  const off = onEngineEvent((e) => onEvent(e, scene, theme, defaultVoice))
  return () => {
    off()
    for (const s of [...chans.values()]) stopSound(s) // NOSONAR
    chans.clear()
    stoppedEarly.clear()
  }
}

// theme.cfg `music = X.ogg` (themeState.MusicFN) lives in data/Music
export function playMusic(scene: Scene, file: string): () => void {
  if (!(file && state.settings.music)) return () => undefined
  const url = `data/Music/${file}`
  scene.load.audio(url, url)
  scene.load.once(`filecomplete-audio-${url}`, () => {
    musicTrack = scene.sound.add(url, { loop: true, volume: masterVolume() * 0.5 })
    musicTrack.play()
    // a pause requested while the track was loading still applies
    if (musicPaused) musicTrack.pause()
  })
  scene.load.start()
  return () => {
    musicTrack?.destroy()
    musicTrack = undefined
  }
}

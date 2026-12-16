// Sound view: engine "sound" events → Phaser audio (uSound.pas PlaySound, voicepacks, theme music).
// Files load on first use; the very first play of a sound waits for its download.

import type { Scene } from "phaser"
import { onSettingsChange, settings } from "../../data/settings.ts"
import { type EngineEvent, onEngineEvent } from "../../engine/events.ts"
import type { TSound } from "../../engine/types.ts"
import { loadAudio } from "./oggFallback.ts"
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

interface LoadCallbacks {
  start: Start
  onMissing?: () => void
}

// runs `start(url)` once the file is cached; falls back to retryUrl, else onMissing.
// A request for a file that is already loading joins that load: each caller keeps its own callbacks.
function whenLoaded(scene: Scene, url: string, retryUrl: string, cb: LoadCallbacks): void {
  const { start, onMissing } = cb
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
    if (!retryUrl) {
      onMissing?.()
    } else if (scene.load.isLoading()) {
      // retry once this load is complete
      scene.load.once("complete", () => whenLoaded(scene, retryUrl, "", cb))
    } else {
      // late failure (Ogg fallback decode): the loader is idle, "complete" will not fire
      whenLoaded(scene, retryUrl, "", cb)
    }
  }
  scene.load.on("loaderror", onError)
  scene.load.once(`filecomplete-audio-${url}`, onLoaded)
  if (joining) return
  loadAudio(scene, url)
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

const mute = { on: false } // uSound isAudioMuted, per session (mute key)
// uSound.pas DampenAudio: volume drops by 7/9 while the window has no focus
const focus = { lost: false }
const dampening = (): number => (focus.lost && settings.dampen ? 2 / 9 : 1)
const masterVolume = (): number => (mute.on ? 0 : (settings.volume / 100) * dampening())

let soundMgr: Phaser.Sound.BaseSoundManager | undefined

// Phaser would pause all sound on blur: with dampening the audio keeps playing, only quieter
function applyDampen(): void {
  if (soundMgr) soundMgr.pauseOnBlur = !settings.dampen
}

export function attachDampen(sound: Phaser.Sound.BaseSoundManager): void {
  soundMgr = sound
  applyDampen()
  onSettingsChange(() => {
    applyDampen()
    applyVolume()
  })
  const set = (lost: boolean): void => {
    focus.lost = lost
    applyVolume()
  }
  globalThis.addEventListener("blur", () => set(true))
  globalThis.addEventListener("focus", () => set(false))
}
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

// mute key (uSound.MuteAudio): returns whether audio is muted now
export function toggleMute(): boolean {
  mute.on = !mute.on
  applyVolume()
  return mute.on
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

// tweens the fade factor from 1 - to (fade in 0 → 1, out 1 → 0); the volume follows it times the master volume
function fade(scene: Scene, s: Phaser.Sound.BaseSound, to: number, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const f = { v: 1 - to }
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

interface PlayOpts {
  theme: string
  vp: string
  done?: () => void // called once when the sound ends, fails or is dropped (voice queue)
}

function playOnce(
  scene: Scene,
  e: Extract<EngineEvent, { type: "sound" }>,
  { theme, vp, done }: PlayOpts,
): void {
  const url = soundUrl(e.snd, theme, vp)
  const fb = e.fallback
  const gen = genOf(e.snd)
  const live = (): boolean => genOf(e.snd) === gen
  const onMissing = fb
    ? () => {
        if (live())
          playOnce(scene, { type: "sound", ...fb }, { theme, vp: fb.voicepack ?? vp, done })
        else done?.()
      }
    : done
  const start: Start = (u) => {
    if (!live()) {
      done?.()
      return
    }
    const s = scene.sound.add(u, { volume: masterVolume() })
    track(e.snd, s)
    s.once("complete", () => s.destroy())
    if (done) s.once("destroy", done)
    s.play()
  }
  if (url) whenLoaded(scene, url, soundUrl(e.snd, theme, vp, true), { start, onMissing })
  else onMissing?.()
}

// uSound.pas AddVoice/PlayNextVoice: team voice lines wait for the previous one to end (max 8 queued)
type SoundEvent = Extract<EngineEvent, { type: "sound" }>
const voiceQueue: { e: SoundEvent; opts: PlayOpts }[] = []
const voiceState = { playing: false, last: undefined as SoundEvent | undefined, epoch: 0 }

function pumpVoice(scene: Scene): void {
  if (voiceState.playing) return
  const next = voiceQueue.shift()
  if (!next) return
  voiceState.playing = true
  voiceState.last = next.e
  const epoch = voiceState.epoch
  playOnce(scene, next.e, {
    ...next.opts,
    done: () => {
      if (epoch !== voiceState.epoch) return // detached meanwhile
      voiceState.playing = false
      if (voiceQueue.length === 0) voiceState.last = undefined // PlayNextVoice: LastVoice.snd = sndNone
      pumpVoice(scene)
    },
  })
}

const sameVoice = (a: SoundEvent | undefined, b: SoundEvent): boolean =>
  a?.snd === b.snd && a.voicepack === b.voicepack

function addVoice(scene: Scene, e: SoundEvent, opts: PlayOpts): void {
  if (sameVoice(voiceState.last, e) || sameVoice(voiceQueue.at(-1)?.e, e)) return
  if (voiceQueue.length >= 8) return
  voiceQueue.push({ e, opts })
  pumpVoice(scene)
}

function startLoop(
  scene: Scene,
  e: Extract<EngineEvent, { type: "loopSound" }>,
  theme: string,
): void {
  const url = soundUrl(e.snd, theme, "Default")
  if (!url) return
  const start = (u: string): void => {
    if (stoppedEarly.delete(e.chan)) return
    const s = scene.sound.add(u, { loop: true, volume: masterVolume() })
    chans.set(e.chan, s)
    track(e.snd, s)
    s.play()
    void fade(scene, s, 1, e.fadems)
  }
  whenLoaded(scene, url, soundUrl(e.snd, theme, "Default", true), { start })
}

function stopChan(scene: Scene, chan: number, fadems: number): void {
  const s = chans.get(chan)
  if (!s) {
    stoppedEarly.add(chan)
    return
  }
  chans.delete(chan)
  void fade(scene, s, 0, fadems).then(() => stopSound(s))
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
  if (!settings.sound) return
  if (e.type === "sound") {
    const opts = { theme, vp: e.voicepack ?? defaultVoice }
    if (e.queued) addVoice(scene, e, opts)
    else playOnce(scene, e, opts)
  } else if (e.type === "loopSound") startLoop(scene, e, theme)
  else if (e.type === "stopChan") stopChan(scene, e.chan, e.fadems)
  else if (e.type === "stopSound") stopSnd(e.snd)
}

export function attachSound(scene: Scene, theme: string, defaultVoice = "Default"): () => void {
  const off = onEngineEvent((e) => onEvent(e, scene, theme, defaultVoice))
  return () => {
    off()
    voiceQueue.length = 0
    voiceState.epoch++
    voiceState.playing = false
    voiceState.last = undefined
    for (const s of [...chans.values()]) stopSound(s) // NOSONAR
    chans.clear()
    stoppedEarly.clear()
  }
}

// theme.cfg `music = X.ogg` (themeState.MusicFN) lives in data/Music
export function playMusic(scene: Scene, file: string): () => void {
  if (!(file && settings.music)) return () => undefined
  const url = `data/Music/${file}`
  loadAudio(scene, url)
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

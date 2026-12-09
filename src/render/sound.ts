// Sound view: engine "sound" events → Phaser audio (uSound.pas PlaySound, voicepacks, theme music).
// Files load on first use; the very first play of a sound waits for its download.
import type { Scene } from "phaser"
import { onEngineEvent } from "../engine/events.ts"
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

function play(scene: Scene, url: string, retryUrl: string): void {
  const volume = state.settings.volume / 100
  if (scene.cache.audio.exists(url)) {
    scene.sound.play(url, { volume })
    return
  }
  if (scene.load.isLoading()) return // queued/loading: skip the cue instead of stacking loads
  scene.load.audio(url, url)
  scene.load.once("filecomplete-audio-" + url, () => scene.sound.play(url, { volume }))
  // the loader is still busy when loaderror fires: retry once this load is complete
  scene.load.once("loaderror", () => {
    if (retryUrl) scene.load.once("complete", () => play(scene, retryUrl, ""))
  })
  scene.load.start()
}

// returns the unsubscribe function
export function attachSound(scene: Scene, theme: string, defaultVoice = "Default"): () => void {
  return onEngineEvent((e) => {
    if (e.type !== "sound" || !state.settings.sound) return
    const voicepack = e.voicepack ?? defaultVoice
    const url = soundUrl(e.snd, theme, voicepack)
    if (url) play(scene, url, soundUrl(e.snd, theme, voicepack, true))
  })
}

// theme.cfg `music = X.ogg` (themeState.MusicFN) lives in data/Music
export function playMusic(scene: Scene, file: string): () => void {
  if (!(file && state.settings.music)) return () => undefined
  const url = `data/Music/${file}`
  let track: Phaser.Sound.BaseSound | undefined
  scene.load.audio(url, url)
  scene.load.once("filecomplete-audio-" + url, () => {
    track = scene.sound.add(url, { loop: true, volume: (state.settings.volume / 100) * 0.5 })
    track.play()
  })
  scene.load.start()
  return () => track?.destroy()
}

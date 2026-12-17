// Menu audio (QTfrontend hwform.cpp main_theme.ogg, mouseoverfilter.cpp steps.ogg on focus).
import { state } from "./state.ts"

let music: HTMLAudioElement | undefined

const vol = (): number => state.settings.volume / 100

export function applyMenuVolume(): void {
  if (music) music.volume = vol() * 0.5
}

function retry(a: HTMLAudioElement): void {
  if (music === a && state.settings.menuMusic) void a.play().catch(() => undefined)
}

// autoplay is blocked before the first gesture: retry on it
function play(a: HTMLAudioElement): void {
  a.play().catch(() => {
    globalThis.addEventListener("pointerdown", () => retry(a), { once: true })
    globalThis.addEventListener("keydown", () => retry(a), { once: true })
  })
}

export function stopMenuMusic(): void {
  music?.pause()
  music = undefined
}

export function startMenuMusic(): void {
  if (!state.settings.menuMusic || state.settings.volume === 0) {
    stopMenuMusic()
    return
  }
  if (music) return
  music = new Audio("data/Music/main_theme.ogg")
  music.loop = true
  applyMenuVolume()
  play(music)
}

let quiet = false

// focus moved by code (screen redraw), not by the user: no step sound
export function quietFocus(target: HTMLElement | undefined | null, opts?: FocusOptions): void {
  quiet = true
  try {
    target?.focus(opts)
  } finally {
    quiet = false
  }
}

// one listener for all menu widgets: focus plays the step sound
export function attachMenuSounds(): void {
  document.addEventListener("focusin", (e) => {
    const t = e.target as HTMLElement
    if (quiet) return
    if (!(state.settings.menuSounds && state.settings.sound && t.closest?.(".menu"))) return
    if (!t.matches("button, input, select, textarea")) return
    const a = new Audio("data/Sounds/steps.ogg")
    a.volume = vol()
    void a.play().catch(() => undefined)
  })
}

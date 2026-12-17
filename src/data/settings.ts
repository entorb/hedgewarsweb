// User settings: one shared object, change notifications for the view and persistence (DONE.md §3.3).

import type { Binds } from "./actionTypes.ts"
import { load, save } from "./storage.ts"

export interface Settings {
  volume: number // 0..100
  sound: boolean
  music: boolean
  halfResLand: boolean // rqBlurryLand
  seenControls: boolean // controls overlay was auto-shown once
  hintsShown: string[] // one-time HUD hints already shown
  uiScale: number // 0.75..1.5, overlay CSS var + Hud camera zoom
  colorblind: boolean // view-side Okabe-Ito team colors
  binds?: Binds // global key map, unset = defaultBinds
  fullscreen: boolean // last user choice, re-applied on the first gesture (browsers need one)
  menuMusic: boolean // main_theme.ogg in the menus (QTfrontend setMusicTrack)
  menuSounds: boolean // steps.ogg on menu focus (mouseoverfilter.cpp)
  zoom: number // default in-game zoom factor
  fpsLimit: number // 0 = browser rate
  showFps: boolean
  tagName: boolean // hog tag defaults at game start (cTagsMask)
  tagHealth: boolean
  tooltips: boolean
  altDamage: boolean // cAltDamage: small damage numbers over hogs
  onlineNick: string // last nick used on the game server
  dampen: boolean // quieter audio while the window has no focus
}

export const settings: Settings = {
  volume: 100,
  sound: true,
  music: true,
  halfResLand: false,
  seenControls: false,
  hintsShown: [],
  uiScale: 1,
  colorblind: false,
  fullscreen: false,
  menuMusic: true,
  menuSounds: true,
  zoom: 1,
  fpsLimit: 0,
  showFps: false,
  tagName: true,
  tagHealth: true,
  tooltips: true,
  altDamage: false,
  dampen: true,
  onlineNick: "",
}

const listeners = new Set<{ fn: () => void }>()

// one entry per registration: the same function registered twice is removed independently
export function onSettingsChange(fn: () => void): () => void {
  const reg = { fn }
  listeners.add(reg)
  return () => {
    listeners.delete(reg)
  }
}

export function notifySettings(): void {
  for (const l of listeners) l.fn()
}

export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
  settings[key] = value
  notifySettings()
}

export const saveSettings = (): Promise<void> => save("settings", settings)

// merges the stored settings over the defaults, notifies once
export async function loadSettings(): Promise<void> {
  const stored = await load<Partial<Settings> & { tagTeam?: boolean }>("settings")
  // profiles saved before the team tag removal still carry the key
  if (stored) stored.tagTeam = undefined
  Object.assign(settings, stored)
  notifySettings()
}

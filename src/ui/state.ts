// Persistent menu state: teams, settings and the last game setup (DONE.md §3.3 Persistence).

import type { MapSettings } from "../data/gameConfig.ts"
import { lang } from "../data/i18n.ts"
import { defaultSchemes, defaultWeaponSets, type Scheme } from "../data/presets.ts"
import type { WeaponSet } from "../data/rules.ts"
import { load, save } from "../data/storage.ts"
import {
  createNamegen,
  localizedDefaultVoice,
  type NameData,
  rollableVoices,
  sampleTeams,
  type Team,
} from "../data/teams.ts"
import { TMapGen } from "../engine/types.ts"
import type { Binds } from "../input/actions.ts"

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
  dampen: boolean // quieter audio while the window has no focus
}

export interface SetupPrefs {
  map: MapSettings
  scheme: string
  weapons: string
  playing: { name: string; color: number; hogCount: number }[]
}

export const randomSeed = (): string => crypto.randomUUID()

export const state = {
  teams: sampleTeams(),
  schemes: structuredClone(defaultSchemes) as Scheme[],
  weaponSets: structuredClone(defaultWeaponSets) as WeaponSet[],
  settings: {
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
  } as Settings,
  prefs: {
    map: {
      seed: randomSeed(),
      theme: "Nature",
      mapgen: TMapGen.mgRandom,
      templateFilter: 0,
      featureSize: 12,
      mazeSize: 0,
    },
    scheme: "Default",
    weapons: "Default",
    playing: [
      { name: "Hedgehogs", color: 0, hogCount: 4 },
      { name: "Hogs of Steel", color: 1, hogCount: 4 },
    ],
  } as SetupPrefs,
}

// text file below data/, "" when missing
export async function readData(path: string): Promise<string> {
  const res = await fetch(`data/${path}`)
  return res.ok ? res.text() : ""
}

export async function loadState(data: NameData): Promise<void> {
  const [teams, schemes, weaponSets, settings, prefs] = await Promise.all([
    load<Team[]>("teams"),
    load<Scheme[]>("schemes"),
    load<WeaponSet[]>("weaponSets"),
    load<Partial<Settings>>("settings"),
    load<Partial<SetupPrefs>>("prefs"),
  ])
  if (teams && teams.length > 0) {
    state.teams = teams
  } else {
    // first start: random hats and hog names, the first team gets the localized Default voice, the rest a random one
    const namegen = createNamegen(data, readData)
    for (const [i, t] of state.teams.entries()) {
      namegen.randomTeamHats(t)
      t.voice =
        i > 0 ? namegen.pick(rollableVoices(data.voices)) : localizedDefaultVoice(data.voices, lang)
      // an unreachable name list must not keep the menu from opening
      await namegen.randomHogNames(t).catch(() => undefined) // NOSONAR
    }
    void saveTeams()
  }
  if (schemes && schemes.length > 0) state.schemes = schemes
  if (weaponSets && weaponSets.length > 0) state.weaponSets = weaponSets
  // profiles saved before the team tag removal still carry the key
  const merged = { ...state.settings, ...settings } as Settings & { tagTeam?: boolean }
  merged.tagTeam = undefined
  state.settings = merged
  state.prefs = { ...state.prefs, ...prefs }
  applyUiScale()
}

// #ui is shrunk by the factor and scaled back up (style.css), so its content fills the screen
export function applyUiScale(): void {
  document.getElementById("ui")?.style.setProperty("--ui-scale", String(state.settings.uiScale))
}

export const saveTeams = (): Promise<void> => save("teams", state.teams)
export const saveSettings = (): Promise<void> => save("settings", state.settings)
export const savePrefs = (): Promise<void> => save("prefs", state.prefs)
export const saveSchemes = (): Promise<void> => save("schemes", state.schemes)
export const saveWeaponSets = (): Promise<void> => save("weaponSets", state.weaponSets)

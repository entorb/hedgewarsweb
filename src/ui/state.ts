// Persistent menu state: teams, settings and the last game setup (DONE.md §3.3 Persistence).

import type { MapSettings } from "../data/gameConfig.ts"
import { defaultSchemes, defaultWeaponSets, type Scheme } from "../data/presets.ts"
import type { WeaponSet } from "../data/rules.ts"
import { load, save } from "../data/storage.ts"
import { sampleTeams, type Team } from "../data/teams.ts"
import { TMapGen } from "../engine/types.ts"

export interface Settings {
  volume: number // 0..100
  sound: boolean
  music: boolean
  halfResLand: boolean // rqBlurryLand
  seenControls: boolean // controls overlay was auto-shown once
  hintsShown: string[] // one-time HUD hints already shown
  uiScale: number // 0.75..1.5, overlay CSS var + Hud camera zoom
  colorblind: boolean // view-side Okabe-Ito team colors
  fullscreen: boolean // last user choice, re-applied on the first gesture (browsers need one)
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

export async function loadState(): Promise<void> {
  const [teams, schemes, weaponSets, settings, prefs] = await Promise.all([
    load<Team[]>("teams"),
    load<Scheme[]>("schemes"),
    load<WeaponSet[]>("weaponSets"),
    load<Partial<Settings>>("settings"),
    load<Partial<SetupPrefs>>("prefs"),
  ])
  if (teams && teams.length > 0) state.teams = teams
  if (schemes && schemes.length > 0) state.schemes = schemes
  if (weaponSets && weaponSets.length > 0) state.weaponSets = weaponSets
  state.settings = { ...state.settings, ...settings }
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

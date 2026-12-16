// Persistent menu state: teams, settings and the last game setup (DONE.md §3.3 Persistence).

import type { MapSettings } from "../../data/gameConfig.ts"
import { lang } from "../../data/i18n.ts"
import { defaultSchemes, defaultWeaponSets, type Scheme } from "../../data/presets.ts"
import type { WeaponSet } from "../../data/rules.ts"
import { loadSettings, settings } from "../../data/settings.ts"
import { load, save } from "../../data/storage.ts"
import {
  createNamegen,
  localizedDefaultVoice,
  type NameData,
  rollableVoices,
  sampleTeams,
  type Team,
} from "../../data/teams.ts"
import { TMapGen } from "../../engine/types.ts"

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
  settings, // shared with the view: data/settings.ts
  prefs: {
    map: {
      seed: randomSeed(),
      theme: "Nature",
      mapgen: TMapGen.mgRandom as TMapGen,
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
  const [teams, schemes, weaponSets, prefs] = await Promise.all([
    load<Team[]>("teams"),
    load<Scheme[]>("schemes"),
    load<WeaponSet[]>("weaponSets"),
    load<Partial<SetupPrefs>>("prefs"),
    loadSettings(),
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
  state.prefs = { ...state.prefs, ...prefs }
  applyUiScale()
}

// #ui is shrunk by the factor and scaled back up (style.css), so its content fills the screen
export function applyUiScale(): void {
  document.getElementById("ui")?.style.setProperty("--ui-scale", String(state.settings.uiScale))
}

export const saveTeams = (): Promise<void> => save("teams", state.teams)
export const savePrefs = (): Promise<void> => save("prefs", state.prefs)
export const saveSchemes = (): Promise<void> => save("schemes", state.schemes)
export const saveWeaponSets = (): Promise<void> => save("weaponSets", state.weaponSets)

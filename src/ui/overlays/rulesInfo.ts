// One-line explanations for schemes and weapon sets on the setup screen (web add-on: Qt shows none).

import type { GameSetup } from "../../data/gameConfig.ts"
import { i18n } from "../../data/i18n.ts"
import { defaultWeaponSets, type Scheme } from "../../data/presets.ts"

const schemeTexts: Readonly<Record<string, string>> = {
  Default: i18n("Classic rules, good for everyone."),
  "Pro Mode": i18n("For experts: short turns, no crates, shared weapons."),
  Shoppa: i18n("Rope battle on solid land, weapons refill every turn."),
  "Clean Slate": i18n("Health and weapons reset every turn, attack as often as you like."),
  Minefield: i18n("200 mines, half health and no crates."),
  "Barrel Mayhem": i18n("The map is full of explosive barrels."),
  "Tunnel Hogs": i18n("A closed arena with lots of mines and barrels."),
  Timeless: i18n("No time limit, every hog has its own weapons."),
  "Thinking with Portals": i18n("Hogs cannot walk: get around with portals."),
  "King Mode": i18n("Each team has a king: if it dies, the team is out."),
  Mutant: i18n("Fast turns, weapons reset every turn."),
  "Construction Mode": i18n("Unlimited attacks, every hog has its own weapons."),
  "The Specialists": i18n("Place your hogs yourself, every hog has its own weapons."),
  "Space Invasion": i18n("A calm map without crates, mines or girders."),
  HedgeEditor: i18n("No time limit or hazards: for building and testing."),
  Racer: i18n("Invulnerable hogs on solid land: race instead of fight."),
}

const weaponTexts: Readonly<Record<string, string>> = {
  Default: i18n("Balanced standard arsenal."),
  Crazy: i18n("Plenty of everything, including the wildest weapons."),
  "Pro Mode": i18n("Fewer, precise weapons for competitive games."),
  "One of Everything": i18n("Every weapon exactly once."),
}

const turnText = (s: Scheme): string =>
  s.turntime >= 9999 ? i18n("No turn limit") : i18n("%1 s turns", s.turntime)

export function schemeInfo(s: Scheme | undefined): string {
  if (!s) return ""
  const facts = [
    turnText(s),
    i18n("%1 health", s.health),
    i18n("Sudden Death after %1 rounds", s.suddendeath),
  ].join(" · ")
  const text = schemeTexts[s.name]
  return text ? `${text} ${facts}` : facts
}

export function weaponsInfo(name: string, schemeNames: readonly string[]): string {
  const text = weaponTexts[name]
  if (text) return text
  if (schemeNames.includes(name)) return i18n("Made for the scheme “%1”.", name)
  return defaultWeaponSets.some((w) => w.name === name)
    ? i18n("Made for the game style “%1”.", name)
    : i18n("Custom weapon set.")
}

// Scheme, weapon set, map and theme names for the start-of-game notice; unknown ones are omitted.
export function setupLines(setup: GameSetup): string[] {
  const { map, scheme, weaponsName } = setup
  const lines = [
    [i18n("Scheme"), scheme.name],
    [i18n("Weapons"), weaponsName],
    [i18n("Map"), map.map],
    [i18n("Theme"), map.theme],
  ]
  return lines.flatMap(([label, name]) => (name ? [`${label}: ${name}`] : []))
}

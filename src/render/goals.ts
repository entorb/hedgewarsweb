// Game mode notice (uWorld.pas InitWorld AddGoal list, locale section 05): shown at game start and
// while the mission key is held.
import { tr } from "../data/locale.ts"
import * as C from "../engine/consts.ts"
import { landState } from "../engine/land/land.ts"
import { vars } from "../engine/variables.ts"

enum Gid {
  Caption = 0,
  SubCaption = 1,
  PlaceKing = 2,
  LowGravity = 3,
  Invulnerable = 4,
  Vampiric = 5,
  Karma = 6,
  King = 7,
  PlaceHog = 8,
  Artillery = 9,
  SolidLand = 10,
  SharedAmmo = 11,
  MineTimer = 12,
  NoMineTimer = 13,
  RandomMineTimer = 14,
  DamageModifier = 15,
  ResetHealth = 16,
  AISurvival = 17,
  InfAttack = 18,
  ResetWeps = 19,
  PerHogAmmo = 20,
  TagTeam = 21,
  MoreWind = 22,
}

// untranslated fallback (en.txt 05:NN)
const EN: readonly string[] = [
  "Game Modes",
  "The following rules apply:",
  "Place the King: Pick a protected starting point for your king",
  "Low Gravity: Watch your step!",
  "Invulnerability: Hogs are (almost) invulnerable",
  "Vampirism: Hogs will be healed for 80% of the damage dealt",
  "Karma: Hogs will be damaged for the damage dealt",
  "Protect the King: Don't let your king die!",
  "Place Hedgehogs: Place your hogs before the game starts",
  "Artillery: Hogs can't walk",
  "Indestructible Terrain: Most weapons won't destroy terrain",
  "Shared Ammo: All teams of the same color share their ammunition",
  "Mine Timers: Mines will detonate after %1 second(s)",
  "Mine Timers: Mines will detonate instantly",
  "Mine Timers: Mines will detonate after 0 - 5 seconds",
  "Damage Modifier: (Almost) all weapons will deal %1% damage",
  "Paramedics: Hogs are healed up to their initial health on end of turn",
  "AI Revival: AI hogs respawn on death",
  "Unlimited Attacks: Attacks don't end your turn",
  "Constant Weaponry: Weapons are reset on end of turn",
  "Per-hog Ammo: Weapons are not shared between hogs",
  "Tag Team: Teams in a clan takes successive turns|Shared Time: Teams within a clan share turn time",
  "Heavy Wind: Wind affects almost everything",
]

const goalText = (id: Gid, arg?: number): string =>
  (tr(5, id) || (EN[id] ?? "")).replace("%1", String(arg ?? ""))

// flag-driven goals in uWorld.pas order (a flag that needs a second goal lists both)
const flagGoals: readonly (readonly [flag: number, ...ids: Gid[]])[] = [
  [C.gfKing, Gid.King],
  [C.gfPlaceHog, Gid.PlaceHog],
  [C.gfTagTeam, Gid.TagTeam],
  [C.gfSharedAmmo, Gid.SharedAmmo],
  [C.gfPerHogAmmo, Gid.PerHogAmmo],
  [C.gfMoreWind, Gid.MoreWind],
  [C.gfLowGravity, Gid.LowGravity],
  [C.gfSolidLand, Gid.SolidLand],
  [C.gfArtillery, Gid.Artillery],
  [C.gfInfAttack, Gid.InfAttack],
  [C.gfResetWeps, Gid.ResetWeps],
  [C.gfResetHealth, Gid.ResetHealth],
  [C.gfKarma, Gid.Karma],
  [C.gfVampiric, Gid.Vampiric],
  [C.gfInvulnerable, Gid.Invulnerable],
  [C.gfAISurvival, Gid.AISurvival],
]

function mineTimerGoal(): string[] {
  const t = vars.cMinesTime
  if (t === 3000) return []
  if (t === 0) return [goalText(Gid.NoMineTimer)]
  return [t < 0 ? goalText(Gid.RandomMineTimer) : goalText(Gid.MineTimer, Math.trunc(t / 1000))]
}

export interface Mission {
  caption: string
  subcaption: string
  lines: string[]
  icon: number // row in Graphics/Missions.png: 0 crown (king), 1 target
}

// null: no special rules, nothing to show
export function goalsMission(luaGoals = ""): Mission | null {
  const flags = landState.GameFlags
  const lines = luaGoals === "" ? [] : luaGoals.split("|")
  for (const [flag, ...ids] of flagGoals) {
    if ((flags & flag) !== 0) lines.push(...ids.map((id) => goalText(id)))
    if (flag === C.gfKing && (flags & C.gfKing) !== 0 && (flags & C.gfPlaceHog) === 0)
      lines.push(goalText(Gid.PlaceKing))
  }
  if (vars.cDamagePercent !== 100) lines.push(goalText(Gid.DamageModifier, vars.cDamagePercent))
  lines.push(...mineTimerGoal())
  if (lines.length === 0) return null
  return {
    caption: goalText(Gid.Caption),
    subcaption: goalText(Gid.SubCaption),
    lines: lines.flatMap((l) => l.split("|")),
    icon: (flags & C.gfKing) === 0 ? 1 : 0,
  }
}

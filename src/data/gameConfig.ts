// Local game setup → engine config commands, as the Qt frontend sends them over IPC
// (QTfrontend/game.cpp commonConfig, ui/widget/gamecfgwidget.cpp getFullConfig, team.cpp teamGameConfig).
// Same format online (v3), so the engine reads only this.
import {
  gfAISurvival,
  gfArtillery,
  gfBorder,
  gfBottomBorder,
  gfDisableGirders,
  gfDisableLandObjects,
  gfDisableWind,
  gfDivideTeams,
  gfInfAttack,
  gfInvulnerable,
  gfKarma,
  gfKing,
  gfLaserSight,
  gfLowGravity,
  gfMoreWind,
  gfPerHogAmmo,
  gfPlaceHog,
  gfRandomOrder,
  gfResetHealth,
  gfResetWeps,
  gfSharedAmmo,
  gfSolidLand,
  gfSwitchHog,
  gfTagTeam,
  gfVampiric,
} from "../engine/consts.ts"
import { TMapGen } from "../engine/types.ts"
import { md5 } from "./md5.ts"
import { type Scheme, teamColors } from "./presets.ts"
import type { Team } from "./teams.ts"

export interface MapSettings {
  map?: string // static map (Maps/<name>), empty or missing = generated
  seed: string
  theme: string
  mapgen: TMapGen
  templateFilter: number // 0 all, 1 small, 2 medium, 3 large, 4 cavern, 5 wacky
  featureSize: number // 1..25
  mazeSize: number // maze/perlin only
}

export interface PlayingTeam {
  team: Team
  color: number // index into teamColors
  hogCount: number
  /** net game: owner nick (eowner, owner hash md5(nick) as hwform.cpp playerHash) */
  owner?: string
  /** net game: another client's team, driven by its messages (erdriven) */
  remote?: boolean
}

/** online game: engine ↔ room relay (ui/online/netLink.ts ↔ scenes/Game) */
export interface NetLink {
  nick: string
  /** one frame's framed engine messages (filtered and batched into one EM) */
  send: (msgs: readonly string[]) => void
  /** remote engine bytes (latin1, buffered until attached); kill = the session ended the game */
  attach: (receive: (data: string) => void, kill: () => void) => () => void
  /** ROUNDFINISHED (engine done, quit or desync), sent once */
  finished: () => void
  /** game scene gone: back to the room; alert = why the game was left */
  done: (alert?: string) => void
}

export interface GameSetup {
  /** set for online games */
  net?: NetLink
  map: MapSettings
  scheme: Scheme
  weaponsName?: string // weapon set name, for the rules notice only
  ammo: string // weapon set: quantity + probability + delay + crate strings
  teams: PlayingTeam[]
}

// Local play: hwform.cpp hashes the net nick; nobody owns teams here.
const LOCAL_PLAYER_HASH = "0".repeat(32)

// gamecfgwidget.cpp getGameFlags
const flagFields: [keyof Scheme, number][] = [
  ["switchhog", gfSwitchHog],
  ["divteams", gfDivideTeams],
  ["solidland", gfSolidLand],
  ["border", gfBorder],
  ["lowgrav", gfLowGravity],
  ["laser", gfLaserSight],
  ["invulnerability", gfInvulnerable],
  ["resethealth", gfResetHealth],
  ["vampiric", gfVampiric],
  ["karma", gfKarma],
  ["artillery", gfArtillery],
  ["randomorder", gfRandomOrder],
  ["king", gfKing],
  ["placehog", gfPlaceHog],
  ["sharedammo", gfSharedAmmo],
  ["disablegirders", gfDisableGirders],
  ["disablelandobjects", gfDisableLandObjects],
  ["aisurvival", gfAISurvival],
  ["infattack", gfInfAttack],
  ["resetweps", gfResetWeps],
  ["perhogammo", gfPerHogAmmo],
  ["disablewind", gfDisableWind],
  ["morewind", gfMoreWind],
  ["tagteam", gfTagTeam],
  ["bottomborder", gfBottomBorder],
]

export function gameFlags(s: Scheme): number {
  return flagFields.reduce((f, [field, bit]) => (s[field] === true ? f | bit : f), 0) >>> 0
}

// gamecfgwidget.cpp getFullConfig (no game style script)
function fullConfig({ map, scheme: s }: GameSetup): string[] {
  const cfg = [
    ...(map.map ? [`emap ${map.map}`] : []),
    `etheme ${map.theme}`,
    `eseed ${map.seed}`,
    `e$gmflags ${gameFlags(s)}`,
    `e$damagepct ${s.damagefactor}`,
    `e$turntime ${s.turntime * 1000}`,
    `e$inithealth ${s.health}`,
    `e$sd_turns ${s.suddendeath}`,
    `e$casefreq ${s.caseprobability}`,
    `e$minestime ${s.minestime * 1000}`,
    `e$minesnum ${s.minesnum}`,
    `e$minedudpct ${s.minedudpct}`,
    `e$explosives ${s.explosives}`,
    `e$airmines ${s.airmines}`,
    `e$healthprob ${s.healthprobability}`,
    `e$hcaseamount ${s.healthcaseamount}`,
    `e$waterrise ${s.waterrise}`,
    `e$healthdec ${s.healthdecrease}`,
    `e$ropepct ${s.ropepct}`,
    `e$getawaytime ${s.getawaytime}`,
    `e$worldedge ${s.worldedge}`,
    `e$template_filter ${map.templateFilter}`,
    `e$feature_size ${map.featureSize}`,
    `e$mapgen ${map.mapgen}`,
    `e$scriptparam ${s.scriptparam ?? ""}`,
  ]
  if (map.mapgen === TMapGen.mgMaze || map.mapgen === TMapGen.mgPerlin) {
    cfg.push(`e$maze_size ${map.mazeSize}`)
  }
  return cfg
}

// team.cpp teamGameConfig (local team, or net team with owner)
function teamConfig(
  { team, color, hogCount, owner, remote }: PlayingTeam,
  initHealth: number,
): string[] {
  const rgb = teamColors[color] ?? 0
  const hash = owner === undefined ? LOCAL_PLAYER_HASH : md5(owner)
  const cfg = [`eaddteam ${hash} ${rgb} ${team.name}`]
  if (remote) cfg.push("erdriven")
  cfg.push(
    `egrave ${team.grave}`,
    `efort ${team.fort}`,
    `evoicepack ${team.voice}`,
    `eflag ${team.flag}`,
  )
  if (owner) cfg.push(`eowner ${owner}`)
  for (const hog of team.hogs.slice(0, hogCount)) {
    cfg.push(`eaddhh ${team.difficulty} ${initHealth} ${hog.name}`, `ehat ${hog.hat}`)
  }
  return cfg
}

// game.cpp commonConfig: "TN" net game (teams with owner), else "TL" local
export function engineConfig(setup: GameSetup): string[] {
  const n = setup.ammo.length / 4
  const ammo = [0, 1, 2, 3].map((i) => setup.ammo.slice(i * n, (i + 1) * n))
  const store = setup.scheme.sharedammo || !setup.scheme.perhogammo
  const net = setup.teams.some((t) => t.owner !== undefined)
  const cfg = [net ? "TN" : "TL", ...fullConfig(setup)]
  for (const t of setup.teams) {
    cfg.push(
      `eammloadt ${ammo[0]}`,
      `eammprob ${ammo[1]}`,
      `eammdelay ${ammo[2]}`,
      `eammreinf ${ammo[3]}`,
    )
    if (store) cfg.push("eammstore")
    cfg.push(...teamConfig(t, setup.scheme.health))
  }
  return cfg
}

// Headless scenario driver for engine tests: flat synthetic land, two teams of two hogs, helpers
// to run ticks and fire a weapon. Expected values follow Pascal semantics (see AGENTS.md Testing).
import { defaultSchemes, defaultWeaponSets } from "../data/presets.ts"
import { ParseCommand } from "../engine/commands.ts"
import { cMaxAngle, cMaxPower, lfBasic } from "../engine/consts.ts"
import { applyConfig, initEngine, startGame, tick } from "../engine/game.ts"
import type { TGear } from "../engine/gears/gear.ts"
import { InitWorldEdges, landState, ResizeLand } from "../engine/land/land.ts"
import type { TAmmoType } from "../engine/types.ts"
import { vars } from "../engine/variables.ts"
import { actionCommand } from "../input/actions.ts"
import { loadPlacementSprites } from "./sprites.ts"

export const W = 1024
export const H = 512
export const GROUND = 400

// flat basic land from `ground` down to the bottom; optional ramp/wall painters
const defaultPaint = (y: number): number => (y >= GROUND ? lfBasic : 0)

export function makeLand(paint?: (x: number, y: number) => number): void {
  ResizeLand(W, H)
  landState.Land.fill(0)
  landState.LandPixels.fill(0)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const v = paint ? paint(x, y) : defaultPaint(y)
      landState.Land[y * W + x] = v
      if (v !== 0) landState.LandPixels[y * W + x] = 0xff_40_80_40
    }
  }
  landState.cWaterLine = H
  InitWorldEdges()
}

export function setupGame(
  seed: string,
  turnTime = 45,
  paint?: (x: number, y: number) => number,
  extra: string[] = [], // engine commands after the defaults, before the teams (e.g. `e$gmflags`)
): void {
  setupTeams(seed, [`e$turntime ${turnTime * 1000}`, ...extra], undefined, paint)
}

// like setupGame with custom teams ([name, color, hog count]); same color = same clan
export function setupTeams(
  seed: string,
  extra: string[],
  teams: [string, number, number][] = [
    ["Red", 0xff_00_00, 2],
    ["Blue", 0x00_00_ff, 2],
  ],
  paint?: (x: number, y: number) => number,
): void {
  makeLand(paint)
  loadPlacementSprites()
  initEngine()
  const scheme = defaultSchemes[0] as (typeof defaultSchemes)[number]
  const ammo = (defaultWeaponSets[0] as { ammo: string }).ammo
  const n = ammo.length / 4
  const team = ([name, color, hogs]: [string, number, number]) => [
    `eammloadt ${ammo.slice(0, n)}`,
    `eammprob ${ammo.slice(n, 2 * n)}`,
    `eammdelay ${ammo.slice(2 * n, 3 * n)}`,
    `eammreinf ${ammo.slice(3 * n)}`,
    "eammstore",
    `eaddteam hash ${color} ${name}`,
    ...Array.from({ length: hogs }, (_, i) => `eaddhh 0 100 ${name}${i + 1}`),
  ]
  applyConfig([
    "TL",
    `eseed ${seed}`,
    "e$gmflags 0",
    "e$turntime 45000",
    "e$minesnum 0",
    "e$explosives 0",
    `e$sd_turns ${scheme.suddendeath}`,
    ...extra,
    ...teams.flatMap(team),
  ])
  startGame()
}

export const curGear = (): TGear => vars.CurrentHedgehog?.Gear as TGear

export const run = (n: number): void => {
  for (let i = 0; i < n; i++) tick()
}

export function runUntil(cond: () => boolean, max = 200_000): number {
  for (let i = 0; i < max; i++) {
    if (cond()) return i
    tick()
  }
  throw new Error("condition not reached")
}

// wait for the first/next turn: hog driven and ready time over
export const waitTurn = (): number =>
  runUntil(
    () => vars.CurrentHedgehog?.Gear != null && vars.ReadyTimeLeft === 0 && vars.TurnTimeLeft > 0,
  )

// Selects `ammo` for the current hog, aims at `angle` (engine units, 0..cMaxAngle) and holds
// attack for power/100 of cMaxPower ticks (Power grows 1 per tick, hedgehog.ts), then releases.
// Needs the weapon's Attack case in the engine (Phase 5a+), otherwise nothing is launched.
export function fire(ammo: TAmmoType, angle: number, power = 100): void {
  const hh = vars.CurrentHedgehog
  if (!hh?.Gear) throw new Error("no current hedgehog, call waitTurn() first")
  hh.CurAmmoType = ammo
  hh.Gear.Angle = Math.min(Math.max(angle, 0), cMaxAngle)
  const cmd = (down: boolean): void => {
    const c = actionCommand("attack", down)
    if (c) ParseCommand(c)
  }
  cmd(true)
  run(Math.round((power / 100) * cMaxPower))
  cmd(false)
}

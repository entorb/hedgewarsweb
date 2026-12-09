// Bot scenario helpers (Phase 7b): one-weapon bot with hogs placed by hand.

import type { THHAmmo } from "../engine/ammos.ts"
import { SetAmmo } from "../engine/ammos.ts"
import { AddCI, DeleteCI } from "../engine/collisions.ts"
import { int2hwFloat } from "../engine/fixed.ts"
import type { TGear, TTeam } from "../engine/gears/gear.ts"
import type { TAmmoType } from "../engine/types.ts"
import { vars } from "../engine/variables.ts"
import { curGear, GROUND, setupGame, waitTurn } from "./scenario.ts"

const hogs = (team: TTeam): TGear[] => team.Hedgehogs.flatMap((h) => (h.Gear ? [h.Gear] : []))

// moves a hog and its collision pixels (the hog is idle, nothing else would update them)
function place(g: TGear, x: number, y: number): void {
  DeleteCI(g)
  g.X = int2hwFloat(x)
  g.Y = int2hwFloat(y)
  g.Active = true
  AddCI(g)
}

export interface Setup {
  level?: number
  turnTime?: number // s, default 45
  me: number // x of the bot hog
  enemy: { x: number; y?: number }
  enemy2?: { x: number; y?: number } // second enemy hog, default far away
  paint?: (x: number, y: number) => number // first enemy hog; its mate is parked far away
}

// Bot game: only `ammo` left in the bot's store, hogs placed on the ground (or at enemy.y).
export function weaponGame(ammo: TAmmoType, s: Setup): { me: TGear; enemies: TGear[] } {
  setupGame("{ai-bazooka-1}", s.turnTime ?? 45, s.paint)
  for (const t of vars.TeamsArray) for (const h of t.Hedgehogs) h.BotLevel = s.level ?? 1
  waitTurn()
  const me = curGear()
  const hh = me.Hedgehog as NonNullable<TGear["Hedgehog"]>
  for (const slot of hh.Ammo as THHAmmo) {
    for (const e of slot) e.Count = e.AmmoType === ammo ? 9 : 0
  }
  SetAmmo(hh, ammo, 9) // the default set may not stock it at all
  ;(hh.Team.Clan as NonNullable<typeof hh.Team.Clan>).TurnNumber = 9 // past every SkipTurns
  const myTeam = vars.CurrentTeam as TTeam
  const enemies = vars.TeamsArray.filter((t) => t.Clan !== myTeam.Clan).flatMap(hogs)
  const ground = GROUND - 9
  const mates = hogs(myTeam).filter((g) => g !== me)
  place(me, s.me, ground)
  place(enemies[0] as TGear, s.enemy.x, s.enemy.y ?? ground)
  place(enemies[1] as TGear, s.enemy2?.x ?? 950, s.enemy2?.y ?? ground)
  for (const m of mates) place(m, 60, ground)
  return { me, enemies }
}

export const enemiesHurt = (enemies: TGear[]): boolean =>
  enemies.some((e) => e.Damage > 0 || e.Health < 100)

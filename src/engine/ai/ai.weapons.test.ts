// Phase 7b scenario tests: a bot with only one weapon left picks it against a set-up target.
import { describe, expect, it } from "vitest"
import { enemiesHurt, weaponGame } from "../../testing/aiScenario.ts"
import { GROUND, runUntil } from "../../testing/scenario.ts"
import { gstHHThinking, lfBasic } from "../consts.ts"
import { int2hwFloat } from "../fixed.ts"
import type { TGear } from "../gears/gear.ts"
import { TAmmoType } from "../types.ts"
import { aia_Weapon } from "./actions.ts"
import { aiState } from "./ai.ts"

// wait for the think result and return the weapons the bot chose
function thinkWeapons(me: TGear): number[] {
  runUntil(() => (me.State & gstHHThinking) !== 0, 200)
  runUntil(() => (me.State & gstHHThinking) === 0, 2000)
  return aiState.BestActions.actions.filter((a) => a.Action === aia_Weapon).map((a) => a.Param)
}

describe("AI batch-1 weapons", () => {
  it("grenade: bot lobs a grenade at the enemy and damages it", () => {
    const { me, enemies } = weaponGame(TAmmoType.amGrenade, { me: 300, enemy: { x: 500 } })
    expect(thinkWeapons(me)).toContain(TAmmoType.amGrenade)
    runUntil(() => enemiesHurt(enemies), 30_000)
  })

  it("cluster bomb: bot throws it at a hog beside a pillar and damages the enemy", () => {
    // the cluster test aims 50 px above the target, so it only scores with a body/ledge on its path
    const pillar = (x: number, y: number): number =>
      y >= GROUND || (x >= 470 && x <= 490 && y >= 360) ? lfBasic : 0
    const { me, enemies } = weaponGame(TAmmoType.amClusterBomb, {
      me: 300,
      enemy: { x: 480, y: 350 },
      enemy2: { x: 500 },
      paint: pillar,
    })
    expect(thinkWeapons(me)).toContain(TAmmoType.amClusterBomb)
    runUntil(() => enemiesHurt(enemies), 30_000)
  })

  it("mortar: bot lobs a mortar shell at the enemy and damages it", () => {
    const { me, enemies } = weaponGame(TAmmoType.amMortar, { me: 300, enemy: { x: 450 } })
    expect(thinkWeapons(me)).toContain(TAmmoType.amMortar)
    runUntil(() => enemiesHurt(enemies), 30_000)
  })

  it("shotgun: bot shoots a close enemy and damages it", () => {
    const { me, enemies } = weaponGame(TAmmoType.amShotgun, { me: 300, enemy: { x: 400 } })
    expect(thinkWeapons(me)).toContain(TAmmoType.amShotgun)
    runUntil(() => enemiesHurt(enemies), 30_000)
  })

  it("desert eagle: bot shoots the enemy in a row and damages it", () => {
    const { me, enemies } = weaponGame(TAmmoType.amDEagle, { me: 300, enemy: { x: 450 } })
    expect(thinkWeapons(me)).toContain(TAmmoType.amDEagle)
    runUntil(() => enemiesHurt(enemies), 30_000)
  })

  it("baseball bat: bot bats an adjacent enemy and damages it", () => {
    const { me, enemies } = weaponGame(TAmmoType.amBaseballBat, { me: 300, enemy: { x: 316 } })
    expect(thinkWeapons(me)).toContain(TAmmoType.amBaseballBat)
    runUntil(() => enemiesHurt(enemies), 30_000)
  })

  it("fire punch: bot punches an adjacent enemy and damages it", () => {
    const { me, enemies } = weaponGame(TAmmoType.amFirePunch, { me: 300, enemy: { x: 316 } })
    expect(thinkWeapons(me)).toContain(TAmmoType.amFirePunch)
    runUntil(() => enemiesHurt(enemies), 30_000)
  })

  it("dynamite: bot drops dynamite beside an adjacent enemy and damages it", () => {
    const { me, enemies } = weaponGame(TAmmoType.amDynamite, {
      me: 300,
      enemy: { x: 310 },
      enemy2: { x: 314 }, // two victims outweigh the bot's own damage
    })
    me.dX = int2hwFloat(1) // dynamite is dropped on the side the hog faces
    for (const e of enemies) e.Health = 30 // weak enough to be killed by the blast
    expect(thinkWeapons(me)).toContain(TAmmoType.amDynamite)
    runUntil(() => enemies.some((e) => e.Damage > 0 || e.Health < 30), 30_000)
  })

  it("air attack: bot calls a bombing run onto the enemy and damages it", () => {
    const { me, enemies } = weaponGame(TAmmoType.amAirAttack, { me: 300, enemy: { x: 500 } })
    expect(thinkWeapons(me)).toContain(TAmmoType.amAirAttack)
    runUntil(() => enemiesHurt(enemies), 30_000)
  })
})

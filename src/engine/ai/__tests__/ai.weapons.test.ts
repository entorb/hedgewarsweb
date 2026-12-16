// Phase 7b scenario tests: a bot with only one weapon left picks it against a set-up target.
import { describe, expect, it } from "vitest"
import { enemiesHurt, weaponGame } from "../../../testing/aiScenario.ts"
import { GROUND, runUntil } from "../../../testing/scenario.ts"
import { gstHHThinking, lfBasic } from "../../consts.ts"
import { int2hwFloat } from "../../fixed.ts"
import type { TGear } from "../../gears/gear.ts"
import { TAmmoType } from "../../types.ts"
import { aia_Weapon } from "../actions.ts"
import { aiState } from "../ai.ts"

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

  it("gas bomb: bot lobs it (TestGrenade) at the enemy and hurts it", () => {
    const { me, enemies } = weaponGame(TAmmoType.amGasBomb, { me: 300, enemy: { x: 500 } })
    expect(thinkWeapons(me)).toContain(TAmmoType.amGasBomb)
    runUntil(() => enemiesHurt(enemies), 30_000)
  })

  it("sticky mine: bot throws it (TestGrenade) at the enemy", () => {
    const { me } = weaponGame(TAmmoType.amSMine, { me: 300, enemy: { x: 500 } })
    expect(thinkWeapons(me)).toContain(TAmmoType.amSMine)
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

  it("watermelon: bot throws it at a hog beside a pillar and damages the enemy", () => {
    const pillar = (x: number, y: number): number =>
      y >= GROUND || (x >= 470 && x <= 490 && y >= 360) ? lfBasic : 0
    const { me, enemies } = weaponGame(TAmmoType.amWatermelon, {
      me: 300,
      enemy: { x: 480, y: 350 },
      enemy2: { x: 500 },
      paint: pillar,
    })
    expect(thinkWeapons(me)).toContain(TAmmoType.amWatermelon)
    runUntil(() => enemiesHurt(enemies), 30_000)
  })

  it("molotov: Pascal TestMolotov never scores (Vy precedence bug kept), bot does not pick it", () => {
    const { me } = weaponGame(TAmmoType.amMolotov, { me: 300, enemy: { x: 450 } })
    expect(thinkWeapons(me)).not.toContain(TAmmoType.amMolotov)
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

  it("sniper rifle: bot aims the laser, shoots the enemy and damages it", () => {
    const { me, enemies } = weaponGame(TAmmoType.amSniperRifle, { me: 300, enemy: { x: 500 } })
    expect(thinkWeapons(me)).toContain(TAmmoType.amSniperRifle)
    runUntil(() => enemiesHurt(enemies), 30_000)
  })

  it("minigun: bot sprays a close enemy and damages it", () => {
    const { me, enemies } = weaponGame(TAmmoType.amMinigun, { me: 300, enemy: { x: 400 } })
    expect(thinkWeapons(me)).toContain(TAmmoType.amMinigun)
    runUntil(() => enemiesHurt(enemies), 30_000)
  })

  it("sine gun: bot fires at a close enemy and damages it", () => {
    const { me, enemies } = weaponGame(TAmmoType.amSineGun, { me: 300, enemy: { x: 400 } })
    expect(thinkWeapons(me)).toContain(TAmmoType.amSineGun)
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

  it("whip: bot cracks the whip at an adjacent enemy and damages it", () => {
    const { me, enemies } = weaponGame(TAmmoType.amWhip, { me: 300, enemy: { x: 316 } })
    expect(thinkWeapons(me)).toContain(TAmmoType.amWhip)
    runUntil(() => enemiesHurt(enemies), 30_000)
  })

  it("hammer: bot hammers an adjacent enemy and damages it", () => {
    const { me, enemies } = weaponGame(TAmmoType.amHammer, { me: 300, enemy: { x: 310 } })
    expect(thinkWeapons(me)).toContain(TAmmoType.amHammer)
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

  it("drill rocket: bot fires it at the enemy and damages it", () => {
    const { me, enemies } = weaponGame(TAmmoType.amDrill, { me: 300, enemy: { x: 450 } })
    expect(thinkWeapons(me)).toContain(TAmmoType.amDrill)
    runUntil(() => enemiesHurt(enemies), 30_000)
  }, 15_000) // long drill flight: ~5 s under full-suite load

  it("bee: bot launches it at the enemy and damages it", () => {
    const { me, enemies } = weaponGame(TAmmoType.amBee, { me: 300, enemy: { x: 450 } })
    expect(thinkWeapons(me)).toContain(TAmmoType.amBee)
    runUntil(() => enemiesHurt(enemies), 30_000)
  })

  it("kamikaze: bot flies into a weak enemy and hurts it", () => {
    const { me, enemies } = weaponGame(TAmmoType.amKamikaze, { me: 300, enemy: { x: 400 } })
    for (const e of enemies) e.Health = 20 // the bot sacrifices itself only for a sure kill
    expect(thinkWeapons(me)).toContain(TAmmoType.amKamikaze)
    runUntil(() => enemiesHurt(enemies), 30_000)
  })

  // the test land is a floating slab: the cake may walk around it (sides, underside) to the far enemy
  it("cake: bot walks it to an enemy and detonates it", () => {
    const { me, enemies } = weaponGame(TAmmoType.amCake, { me: 300, enemy: { x: 400 } })
    expect(thinkWeapons(me)).toContain(TAmmoType.amCake)
    runUntil(() => enemiesHurt(enemies), 30_000)
  })
})

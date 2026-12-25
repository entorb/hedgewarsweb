// web addition: a local hog starts its turn with a usable weapon (teams.ts autoSelectWeapon)
import { expect, it } from "vitest"
import { run, runUntil, setupGame, waitTurn } from "../../../testing/scenario.ts"
import { cycleWeapon, SetAmmo } from "../../ammos.ts"
import { ParseCommand } from "../../commands.ts"
import { onEngineEvent } from "../../events.ts"
import { TAmmoType, TGameType } from "../../types.ts"
import { vars } from "../../variables.ts"
import type { THedgehog } from "../gear.ts"

function nextTurn(): void {
  const hh = vars.CurrentHedgehog
  vars.TurnTimeLeft = 0
  runUntil(() => vars.CurrentHedgehog !== hh && vars.TurnTimeLeft > 0)
  waitTurn()
}

// 2 teams x 2 hogs: the same hog is back after 4 turns
const backToSameHog = (): void => {
  for (let i = 0; i < 4; i++) nextTurn()
}

it("keeps the last usable weapon, else picks the first usable in slot order", () => {
  setupGame("turnweap")
  waitTurn()
  const hh = vars.CurrentHedgehog as THedgehog
  SetAmmo(hh, TAmmoType.amBazooka, 5)
  SetAmmo(hh, TAmmoType.amBee, 0)
  SetAmmo(hh, TAmmoType.amMortar, 1)
  SetAmmo(hh, TAmmoType.amGrenade, 3)
  ParseCommand(`/setweap ${String.fromCodePoint(TAmmoType.amGrenade)}`)
  run(1)
  expect(hh.CurAmmoType).toBe(TAmmoType.amGrenade)

  backToSameHog()
  expect(vars.CurrentHedgehog).toBe(hh)
  expect(hh.CurAmmoType).toBe(TAmmoType.amGrenade)

  SetAmmo(hh, TAmmoType.amGrenade, 0)
  ;(vars.Ammoz[TAmmoType.amBazooka] as { SkipTurns: number }).SkipTurns = 100 // NOSONAR
  backToSameHog()
  expect(hh.CurAmmoType).toBe(TAmmoType.amMortar)
})

it("keeps automatic turn-start weapon selection out of net games", () => {
  setupGame("turnweap-net")
  vars.GameType = TGameType.gmtNet
  const sent: string[] = []
  const off = onEngineEvent((e) => {
    if (e.type === "ipc") sent.push(e.msg)
  })

  waitTurn()
  off()
  expect((vars.CurrentHedgehog as THedgehog).CurAmmoType).toBe(TAmmoType.amNothing)
  expect(sent.filter((m) => m[1] === "w")).toEqual([])
})

it("cycles selectable weapons across slots, wrapping, skipping empty and delayed ones", () => {
  setupGame("turnweap")
  waitTurn()
  const hh = vars.CurrentHedgehog as THedgehog
  for (let a = 1; a <= TAmmoType.amMinigun; a++) SetAmmo(hh, a as TAmmoType, 0)
  for (const a of [TAmmoType.amBazooka, TAmmoType.amGrenade, TAmmoType.amAirAttack])
    SetAmmo(hh, a, 1)
  const air = vars.Ammoz[TAmmoType.amAirAttack] as { SkipTurns: number }
  const airSkip = air.SkipTurns
  air.SkipTurns = -1 // no delay
  const from = (cur: TAmmoType, step: 1 | -1): TAmmoType => {
    hh.CurAmmoType = cur
    return cycleWeapon(hh, step)
  }
  expect(from(TAmmoType.amBazooka, 1)).toBe(TAmmoType.amGrenade)
  expect(from(TAmmoType.amGrenade, 1)).toBe(TAmmoType.amAirAttack)
  expect(from(TAmmoType.amAirAttack, 1)).toBe(TAmmoType.amBazooka)
  expect(from(TAmmoType.amBazooka, -1)).toBe(TAmmoType.amAirAttack)
  expect(from(TAmmoType.amNothing, 1)).toBe(TAmmoType.amBazooka)
  expect(from(TAmmoType.amNothing, -1)).toBe(TAmmoType.amAirAttack)
  const bazooka = vars.Ammoz[TAmmoType.amBazooka] as { SkipTurns: number }
  const skip = bazooka.SkipTurns
  bazooka.SkipTurns = 100
  expect(from(TAmmoType.amAirAttack, 1)).toBe(TAmmoType.amGrenade)
  bazooka.SkipTurns = skip
  air.SkipTurns = airSkip
})

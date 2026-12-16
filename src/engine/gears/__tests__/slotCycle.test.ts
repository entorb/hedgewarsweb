// F1 pressed repeatedly: only usable weapons of the slot, then empty hands (uGearsHedgehog.pas:60)
import { expect, it } from "vitest"
import { run, setupGame, waitTurn } from "../../../testing/scenario.ts"
import { SetAmmo } from "../../ammos.ts"
import { ParseCommand } from "../../commands.ts"
import { AMMO_INFINITE } from "../../consts.ts"
import { TAmmoType } from "../../types.ts"
import { vars } from "../../variables.ts"
import type { THedgehog } from "../gear.ts"

it("cycles slot 1 through the available weapons only", () => {
  setupGame("slots")
  waitTurn()
  const hh = vars.CurrentHedgehog as THedgehog
  const counts: [TAmmoType, number][] = [
    [TAmmoType.amBazooka, AMMO_INFINITE],
    [TAmmoType.amBee, 2],
    [TAmmoType.amMortar, 0],
    [TAmmoType.amDrill, 1], // delayed below
    [TAmmoType.amSnowball, 0],
    [TAmmoType.amKnife, 1],
  ]
  for (const [a, n] of counts) SetAmmo(hh, a, n)
  const drill = vars.Ammoz[TAmmoType.amDrill] as { SkipTurns: number }
  drill.SkipTurns = 100
  hh.CurAmmoType = TAmmoType.amNothing

  const seen = Array.from({ length: 5 }, () => {
    ParseCommand("slot 1")
    run(1)
    return hh.CurAmmoType
  })
  expect(seen).toEqual([
    TAmmoType.amBazooka,
    TAmmoType.amBee,
    TAmmoType.amKnife,
    TAmmoType.amNothing,
    TAmmoType.amBazooka,
  ])
})

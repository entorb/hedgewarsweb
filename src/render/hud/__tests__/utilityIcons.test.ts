import { expect, it } from "vitest"
import { _1_5 } from "../../../engine/fixedConsts.ts"
import { initEngine } from "../../../engine/game.ts"
import { TAmmoType } from "../../../engine/types.ts"
import { vars } from "../../../engine/variables.ts"
import { activeUtilities } from "../utilityIcons.ts"

it("lists active global utility effects in HUD order", () => {
  initEngine()
  expect(activeUtilities()).toEqual([])
  vars.cLaserSighting = true
  vars.cLowGravity = true
  vars.cDamageModifier = _1_5
  expect(activeUtilities()).toEqual([
    TAmmoType.amExtraDamage,
    TAmmoType.amLowGravity,
    TAmmoType.amLaserSight,
  ])
})

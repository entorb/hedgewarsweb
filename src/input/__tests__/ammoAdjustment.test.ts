import { expect, it } from "vitest"
import { AmmozInit } from "../../engine/ammoz.ts"
import { ammoprop_SetBounce, ammoprop_Timerable } from "../../engine/consts.ts"
import { TAmmoType } from "../../engine/types.ts"
import { ammoAdjustment } from "../ammoAdjustment.ts"

it("offers bounce-only adjustment for mines while Precise is held", () => {
  const props = AmmozInit[TAmmoType.amMine]?.Ammo.Propz ?? 0
  expect(props & ammoprop_Timerable).toBe(0)
  expect(props & ammoprop_SetBounce).not.toBe(0)
  expect(ammoAdjustment(props, false)).toBeNull()
  expect(ammoAdjustment(props, true)).toBe("bounce")
})

it("prefers bounciness over the timer only with Precise and support for it", () => {
  const both = ammoprop_Timerable | ammoprop_SetBounce
  expect(ammoAdjustment(both, false)).toBe("timer")
  expect(ammoAdjustment(both, true)).toBe("bounce")
  expect(ammoAdjustment(ammoprop_Timerable, true)).toBe("timer")
  expect(ammoAdjustment(0, true)).toBeNull()
})

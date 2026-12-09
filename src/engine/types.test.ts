import { expect, it } from "vitest"
import { TAmmoType, TGearType, TSound, TSprite } from "./types.ts"

// ordinals must match uTypes.pas (Pascal ord(), used in arrays, scripts and the net protocol)
it("enum ordinals match uTypes.pas", () => {
  expect(TGearType.gtBee).toBe(9)
  expect(TGearType.gtMinigunBullet).toBe(68)
  expect(TAmmoType.amMinigun).toBe(59)
  expect(TSound.sndNone).toBe(0)
  expect(TSprite.sprWater).toBe(0)
})

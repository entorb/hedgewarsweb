import { expect, it } from "vitest"
import { TAmmoStrId, TAmmoType, TGearType, TSound, TSprite } from "../types.ts"

// ordinals must match uTypes.pas (Pascal ord(), used in arrays, scripts and the net protocol)
it("enum ordinals match uTypes.pas", () => {
  expect(TGearType.gtBee).toBe(9)
  expect(TGearType.gtMinigunBullet).toBe(68)
  expect(TAmmoType.amMinigun).toBe(59)
  expect(TSound.sndNone).toBe(0)
  expect(TSprite.sprWater).toBe(0)
})

// spriteKey/ammoName look names up via Object.keys(X)[value]: values must be 0..n in key order
it("TSprite and TAmmoStrId values equal their key index", () => {
  for (const e of [TSprite, TAmmoStrId]) {
    expect(Object.values(e)).toEqual(Object.keys(e).map((_, i) => i))
  }
})

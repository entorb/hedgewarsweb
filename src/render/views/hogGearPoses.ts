// Hog poses for DrawHH CurAmmoGear.Kind branches (uGearsRender.pas:602-860) not handled in hogView.ts. View only.
import { gstAnimation } from "../../engine/consts.ts"
import type { TGear } from "../../engine/gears/gear.ts"
import { TGearType, TSprite } from "../../engine/types.ts"
import type { Hand, Pose } from "./hogView.ts"

// frame of the "hhwalk" sheet holding the ice block (Hedgehog.png rect x 128, bottom y 96)
export const ICE_FRAME = 20

export const smokeAngle = (now: number): number => Math.trunc(now / 16) % 360

interface Ctx {
  g: TGear
  sx: number
  sy: number
  sign: number
  aangle: number
}

const body = (row: number, step: number, dir: number, hat: Pose["hat"]): Pose => ({
  row,
  step,
  dir,
  angle: 0,
  at: "sprite",
  hat,
})
const withHand = (p: Pose, hand: Hand): Pose => ({ ...p, hand })

const idle = (dir: number, hand?: Hand): Pose => ({ ...body(0, 0, dir, "anim"), row: null, hand })

const hidden = (spr: TSprite, frame: number, c: Ctx, dir = c.sign): Pose =>
  withHand(body(-1, 0, dir, null), {
    spr,
    frame,
    x: c.sx,
    y: c.sy,
    angle: 0,
    dir,
    framed: frame > 0,
  })

const aimed = (c: Ctx, spr: TSprite, frame: number, framed: boolean): Hand => ({
  spr,
  frame,
  x: c.sx - 1 + 8 * c.sign,
  y: c.sy + 1,
  angle: c.aangle,
  dir: c.sign,
  framed,
})

const flame = (): number => Math.trunc(performance.now() / 125) % 4

const handOnly = (spr: TSprite) => (c: Ctx) => idle(c.sign, aimed(c, spr, 0, false))

const table: Partial<Record<TGearType, (c: Ctx, cur: TGear) => Pose>> = {
  [TGearType.gtSniperRifleShot]: (c, cur) =>
    withHand(
      body(0, 4, c.sign, "static"),
      aimed(c, TSprite.sprSniperRifle, cur.State & gstAnimation ? 1 : 0, true),
    ),
  [TGearType.gtBallGun]: handOnly(TSprite.sprHandBallgun),
  [TGearType.gtLandGun]: handOnly(TSprite.sprHandLandGun),
  [TGearType.gtIceGun]: handOnly(TSprite.sprIceGun),
  [TGearType.gtFlamethrower]: (c) =>
    idle(c.sign, aimed(c, TSprite.sprHandFlamethrower, flame(), true)),
  [TGearType.gtBlowTorch]: (c) =>
    withHand(
      body(3, (c.g.Hedgehog?.visStepPos ?? 0) >> 1, c.sign, "static"),
      aimed(c, TSprite.sprBlowTorch, 0, false),
    ),
  [TGearType.gtFirePunch]: (c) => body(1, 4, c.sign, null),
  [TGearType.gtPickHammer]: (c) => body(-1, 0, c.sign, null),
  [TGearType.gtWhip]: (c) => hidden(TSprite.sprWhip, 1, c),
  [TGearType.gtHammer]: (c) => hidden(TSprite.sprHammer, 1, c),
  [TGearType.gtResurrector]: (c) => hidden(TSprite.sprHandResurrector, 0, c, 0),
  [TGearType.gtMinigun]: (c) => body(0, 5, c.sign, "static"),
}

export const extraGearPose = (cur: TGear, c: Ctx): Pose | null => table[cur.Kind]?.(c, cur) ?? null

// Freezer: uGearsHandlersMess.pas doStepIceGun (+ updateFuel, updateTarget).
import { AddCI, CheckCoordInWater, DeleteCI } from "../../collisions.ts"
import {
  cBarrelHealth,
  gmAttack,
  gmDown,
  gmUp,
  gstAttacking,
  gstCollision,
  gstFrozen,
  gstHHDriven,
  gstInvisible,
  gstNoGravity,
  lfIce,
  NoPointX,
} from "../../consts.ts"
import { emit, LoopSound, PlaySound, StopSoundChan, visualRandom } from "../../events.ts"
import {
  AngleCos,
  AngleSin,
  Distance,
  hwAdd,
  hwEq,
  type hwFloat,
  hwLt,
  hwMul,
  hwNeg,
  hwRound,
  hwSqr,
  hwSub,
  int2hwFloat,
  SignAs,
} from "../../fixed.ts"
import { _4 } from "../../fixedConsts.ts"
import { FillRoundInLandFT, fillType } from "../../land/graphics.ts"
import { DrawIceBreak } from "../../land/ice.ts"
import { landState } from "../../land/land.ts"
import { ForcePlaceOnLand } from "../../land/placement.ts"
import { TGearType, THogEffect, TSound, TSprite, TVisualGearType, TWorldEdge } from "../../types.ts"
import { vars } from "../../variables.ts"
import { AddVisualGear } from "../../visual/visualGears.ts"
import type { TGear } from "../gear.ts"
import { AfterAttack, HedgehogChAngle } from "../hedgehog.ts"
import { DeleteGear } from "../list.ts"
import {
  CheckCollision,
  CheckGearNear,
  CheckGearNearXY,
  GearsNear,
  SetAllHHToActive,
  WorldWrap,
} from "../utils.ts"

const iceWaitCollision = 0
const iceCollideWithGround = 1
const iceCollideWithWater = 5
const groundFreezingTime = 1000
const iceRadius = 32
const iceHeight = 40

// QWordValue (magnitude) as a number, exact below 2^53
const qw = (a: hwFloat): number => a.Round * 2 ** 32 + a.Frac

const inLand = (x: number, y: number): boolean =>
  (x & landState.LAND_WIDTH_MASK) === 0 && (y & landState.LAND_HEIGHT_MASK) === 0
const landAt = (x: number, y: number): number =>
  landState.Land[y * landState.LAND_WIDTH + x] as number

// restart the beam loop when the beam mode (Tag) changes
function beamSound(Gear: TGear, tag: number, snd: TSound): void {
  if (Gear.Tag === tag) return
  StopSoundChan(Gear.SoundChannel)
  Gear.SoundChannel = LoopSound(snd)
  Gear.Tag = tag
}

// uGearsHandlersMess.pas:6498 fuel text value and drain
function updateFuel(Gear: TGear): void {
  const t = Math.trunc(Gear.Health / 10)
  if (t !== Gear.Damage && (vars.GameTicks & 0x3f) === 0) Gear.Damage = t
  if ((Gear.Message & (gmUp | gmDown)) === 0) {
    beamSound(Gear, 1, TSound.sndIceBeam)
    if (vars.GameTicks % 10 === 0) Gear.Health--
  } else {
    beamSound(Gear, 2, TSound.sndIceBeamIdle)
    if (vars.GameTicks % 40 === 0) Gear.Health--
  }
}

// uGearsHandlersMess.pas:6533 restart the beam at the hog
function updateTarget(Gear: TGear, newX: hwFloat, newY: hwFloat): void {
  Gear.dX = newX
  Gear.dY = newY
  Gear.Pos = 0
  Gear.Target.X = NoPointX
  Gear.LastDamage = null
  const hg = Gear.Hedgehog?.Gear as TGear
  Gear.X = hg.X
  Gear.Y = hg.Y
}

// uGearsHandlersMess.pas:6575 aim changed or the target pixel melted away?
function retarget(Gear: TGear, ndX: hwFloat, ndY: hwFloat): boolean {
  if (!(hwEq(ndX, Gear.dX) && hwEq(ndY, Gear.dY)) || (Gear.Message & (gmUp | gmDown)) !== 0) {
    return true
  }
  const T = Gear.Target
  const s = landState
  if (T.X === NoPointX || !inLand(T.X, T.Y) || landAt(T.X, T.Y) !== 0) return false
  if (CheckCoordInWater(T.X, T.Y)) return false
  const r = Gear.Radius * 3
  if (CheckGearNearXY(TGearType.gtAirMine, int2hwFloat(T.X), int2hwFloat(T.Y), r, r) !== null) {
    return false
  }
  return !(s.WorldEdge === TWorldEdge.weBounce && (T.X > s.rightX || T.X < s.leftX))
}

// uGearsHandlersMess.pas:6587 beam tip not far outside the map
function inReach(Gear: TGear): boolean {
  const mw = Math.max(landState.LAND_WIDTH, 4096)
  const mh = Math.max(landState.LAND_HEIGHT, 4096)
  const x = hwRound(hwAdd(Gear.X, Gear.dX))
  const y = hwRound(hwAdd(Gear.Y, Gear.dY))
  return !(x > mw * 2 || x < -mw * 2 || y < -mh * 2 || y > mh + 512)
}

// target pixel hit by the sea ice check
function seaIce(x: number, y: number): boolean {
  const s = landState
  if (!inLand(x, y) || landAt(x, y) !== lfIce) return false
  const edge = iceHeight + 5
  return (
    y + edge > s.cWaterLine ||
    (s.WorldEdge === TWorldEdge.weSea && (x + edge > s.rightX || x - edge < s.leftX))
  )
}

// uGearsHandlersMess.pas:6657 frost particles (visual)
function frostDust(iter: TGear): void {
  for (let t = 0; t <= 5; t++) {
    const vg = AddVisualGear(
      hwRound(iter.X) + visualRandom(4) - 8,
      hwRound(iter.Y) + visualRandom(8),
      TVisualGearType.vgtDust,
      1,
    )
    if (vg === null) continue
    const i = visualRandom(100) + 155
    vg.Tint = ((i << 24) | (i << 16) | (0xff << 8) | (visualRandom(200) + 55)) >>> 0
    vg.Angle = visualRandom(360)
    vg.dX = 0.001 * visualRandom(80)
    vg.dY = 0.001 * visualRandom(80)
  }
}

function vaporize(iter: TGear, spread: number, scale: number): void {
  const vg = AddVisualGear(
    hwRound(iter.X) - spread + visualRandom(spread * 2),
    hwRound(iter.Y) - spread - visualRandom(spread),
    TVisualGearType.vgtSmoke,
  )
  if (vg) vg.Scale = scale
  PlaySound(TSound.sndVaporize)
}

// uGearsHandlersMess.pas:6695 air mine in the map turns into an ice block, else it drops
function freezeAirMine(Gear: TGear, iter: TGear, nd: [hwFloat, hwFloat]): void {
  const s = landState
  iter.Damage = 0
  iter.State |= gstFrozen
  const x = hwRound(iter.X)
  const y = hwRound(iter.Y)
  if (x < s.rightX - 16 && x > s.leftX + 16 && y > s.topY + 16 && y < s.LAND_HEIGHT - 16) {
    AddCI(iter)
    iter.X = int2hwFloat(Math.min(s.rightX - 16, Math.max(x, s.leftX + 16)))
    iter.Y = int2hwFloat(Math.min(s.LAND_HEIGHT - 16, Math.max(y, s.topY + 16)))
    ForcePlaceOnLand(hwRound(iter.X) - 16, hwRound(iter.Y) - 16, TSprite.sprFrozenAirMine, {
      Frame: 0,
      LandFlags: lfIce,
    })
    iter.State |= gstInvisible
    return
  }
  updateTarget(Gear, nd[0], nd[1])
  Gear.FlightTime = 0
  Gear.Timer = iceWaitCollision
  Gear.Power = vars.GameTicks
  iter.State &= ~gstNoGravity
}

type Freezer = (Gear: TGear, iter: TGear, nd: [hwFloat, hwFloat]) => void
const freezers: Partial<Record<TGearType, Freezer>> = {
  // dud mine block
  [TGearType.gtMine]: (_g, iter) => {
    iter.State |= gstFrozen
    vaporize(iter, 4, 0.5)
    iter.Health = 0
    iter.Damage = 0
    iter.State &= ~gstAttacking
  },
  // disabled sticky mine drops into the water
  [TGearType.gtSMine]: (_g, iter) => {
    iter.State |= gstFrozen
    iter.CollisionMask = 0
    vaporize(iter, 2, 0.4)
    iter.State &= ~gstAttacking
  },
  [TGearType.gtCase]: (_g, iter) => {
    DeleteCI(iter)
    iter.State |= gstFrozen
    AddCI(iter)
  },
  [TGearType.gtAirMine]: freezeAirMine,
  [TGearType.gtExplosives]: (_g, iter) => {
    iter.State |= gstFrozen
    iter.Health += cBarrelHealth
  },
}

// uGearsHandlersMess.pas:6648 freeze mines/explosives/cases near the target
function freezeGear(Gear: TGear, iter: TGear, nd: [hwFloat, hwFloat]): void {
  const freeze = freezers[iter.Kind]
  if ((iter.State & gstFrozen) !== 0 || !freeze) return
  const T = Gear.Target
  if (Math.abs(hwRound(iter.X) - T.X) + Math.abs(hwRound(iter.Y) - T.Y) + 2 >= 2 * iceRadius) return
  const d = Distance(hwSub(iter.X, int2hwFloat(T.X)), hwSub(iter.Y, int2hwFloat(T.Y)))
  if (!hwLt(d, int2hwFloat(iceRadius * 2))) return
  frostDust(iter)
  PlaySound(TSound.sndHogFreeze)
  freeze(Gear, iter, nd)
}

// uGearsHandlersMess.pas:6638 ice circle on the land at the target
function freezeGround(Gear: TGear, nd: [hwFloat, hwFloat]): void {
  const s = landState
  const T = Gear.Target
  FillRoundInLandFT(T.X, T.Y, iceRadius, fillType.icePixel)
  const x = Math.min(Math.max(T.X - iceRadius, 0), s.LAND_WIDTH - 1)
  const y = Math.min(Math.max(T.Y - iceRadius, 0), s.LAND_HEIGHT - 1)
  const w = Math.min(2 * iceRadius, s.LAND_WIDTH - x - 1)
  emit({
    type: "landChanged",
    rect: { x, y, w, h: Math.min(2 * iceRadius, s.LAND_HEIGHT - y - 1) },
  })
  for (let iter = vars.GearsList; iter !== null; iter = iter.NextGear) freezeGear(Gear, iter, nd)
  SetAllHHToActive()
  Gear.Timer = iceWaitCollision
  Gear.Power = vars.GameTicks
}

// uGearsHandlersMess.pas:6743 ice sheet on the water
function freezeWater(Gear: TGear): void {
  const T = Gear.Target
  const edge = iceHeight + 5
  PlaySound(TSound.sndHogFreeze)
  if (CheckCoordInWater(T.X, T.Y)) DrawIceBreak(T.X, T.Y, iceRadius, iceHeight)
  else if (T.Y + edge > landState.cWaterLine) DrawIceBreak(T.X, T.Y + edge, iceRadius, iceHeight)
  else if (T.X + edge > landState.rightX) DrawIceBreak(T.X + edge, T.Y, iceRadius, iceHeight)
  else DrawIceBreak(T.X - edge, T.Y, iceRadius, iceHeight)
  SetAllHHToActive()
  Gear.Timer = iceWaitCollision
}

// uGearsHandlersMess.pas:6757 freeze nearby hogs
function freezeHogs(Gear: TGear, HHGear: TGear): void {
  const T = Gear.Target
  const hogs = GearsNear(int2hwFloat(T.X), int2hwFloat(T.Y), TGearType.gtHedgehog, Gear.Radius * 2)
  for (const h of hogs) {
    const hh = h.Hedgehog
    if (h === HHGear || vars.GameTicks % 5 !== 0 || !hh) continue
    h.Active = true
    const f = hh.Effects[THogEffect.heFrozen]
    if (f < 256) hh.Effects[THogEffect.heFrozen] = f + 1
    else if (f === 256) {
      hh.Effects[THogEffect.heFrozen] = 200_000 - 1
      PlaySound(TSound.sndHogFreeze)
    }
  }
}

// uGearsHandlersMess.pas:6608 start the freezing timer when the beam reaches land or water
function startFreezing(Gear: TGear): void {
  const T = Gear.Target
  const r = Gear.Radius * 4
  CheckCollision(Gear)
  const mine = CheckGearNearXY(TGearType.gtAirMine, int2hwFloat(T.X), int2hwFloat(T.Y), r, r)
  if ((Gear.State & gstCollision) !== 0 || mine !== null) {
    if (Gear.Timer === iceWaitCollision) {
      Gear.Timer = iceCollideWithGround
      Gear.Power = vars.GameTicks
    }
  } else if ((CheckCoordInWater(T.X, T.Y) || seaIce(T.X, T.Y)) && Gear.Timer === iceWaitCollision) {
    Gear.Timer = iceCollideWithWater
    Gear.Power = vars.GameTicks
  }
}

// uGearsHandlersMess.pas:6606 beam has a target: freeze land, water, gears and hogs there
function atTarget(Gear: TGear, HHGear: TGear, nd: [hwFloat, hwFloat]): void {
  const T = Gear.Target
  startFreezing(Gear)
  if (Math.abs(hwRound(Gear.X) - T.X) < 2 && Math.abs(hwRound(Gear.Y) - T.Y) < 2) {
    Gear.X = HHGear.X
    Gear.Y = HHGear.Y
  }
  const dt = vars.GameTicks - Gear.Power
  if (Gear.Timer === iceCollideWithGround && dt > groundFreezingTime) freezeGround(Gear, nd)
  if (Gear.Timer === iceCollideWithWater && dt > groundFreezingTime / 2) freezeWater(Gear)
  freezeHogs(Gear, HHGear)
}

function setTarget(Gear: TGear, HHGear: TGear, gX: number, gY: number): void {
  Gear.Target.X = gX
  Gear.Target.Y = gY
  Gear.X = HHGear.X
  Gear.Y = HHGear.Y
}

// uGearsHandlersMess.pas:6773 no target yet: does the beam tip hit something?
function hitsSomething(Gear: TGear, gX: number, gY: number, t: number): boolean {
  const s = landState
  if (t > 400 && (CheckCoordInWater(gX, gY) || (inLand(gX, gY) && landAt(gX, gY) !== 0))) {
    return true
  }
  if (s.WorldEdge === TWorldEdge.weBounce && (gX > s.rightX || gX < s.leftX)) return true
  const iter = CheckGearNear(Gear, TGearType.gtAirMine, Gear.Radius * 2, Gear.Radius * 2)
  return iter !== null && iter.State !== gstFrozen
}

// uGearsHandlersMess.pas:6593 move the beam tip one step
function extendBeam(Gear: TGear, HHGear: TGear, nd: [hwFloat, hwFloat]): void {
  Gear.X = hwAdd(Gear.X, Gear.dX)
  Gear.Y = hwAdd(Gear.Y, Gear.dY)
  const gX = hwRound(Gear.X)
  const gY = hwRound(Gear.Y)
  if (Gear.Target.X !== NoPointX) {
    atTarget(Gear, HHGear, nd)
    Gear.Pos++
    return
  }
  const t = hwRound(hwAdd(hwSqr(hwSub(Gear.X, HHGear.X)), hwSqr(hwSub(Gear.Y, HHGear.Y))))
  if (hitsSomething(Gear, gX, gY, t)) setTarget(Gear, HHGear, gX, gY)
}

// uGearsRender.pas:1708 frost sparkles at the beam tip, denser near the hog
function frostSparkle(Gear: TGear, HHGear: TGear): void {
  const d = Math.sqrt(
    hwRound(hwAdd(hwSqr(hwSub(Gear.X, HHGear.X)), hwSqr(hwSub(Gear.Y, HHGear.Y)))),
  )
  if (vars.GameTicks % Math.max(1, 50 - Math.round(d / 4)) !== 0) return
  const vg = AddVisualGear(hwRound(Gear.X), hwRound(Gear.Y), TVisualGearType.vgtDust, 1)
  if (!vg) return
  const i = visualRandom(100) + 155
  vg.Tint = ((i << 24) | (i << 16) | (0xff << 8) | (visualRandom(200) + 55)) >>> 0
  vg.Angle = visualRandom(360)
  vg.dX = 0.001 * visualRandom(80)
  vg.dY = 0.001 * visualRandom(80)
}

// uGearsHandlersMess.pas:6547
export function doStepIceGun(Gear: TGear): void {
  const HHGear = Gear.Hedgehog?.Gear ?? null
  if (
    (Gear.Message & gmAttack) !== 0 ||
    Gear.Health === 0 ||
    HHGear === null ||
    (HHGear.State & gstHHDriven) === 0 ||
    qw(HHGear.dX) > 4_294_967
  ) {
    StopSoundChan(Gear.SoundChannel)
    DeleteGear(Gear)
    AfterAttack()
    return
  }
  updateFuel(Gear)
  frostSparkle(Gear, HHGear)
  const edge = landState.WorldEdge
  // FlightTime counts the world wraps of the beam
  if (edge !== TWorldEdge.weBounce && WorldWrap(Gear)) {
    if (edge === TWorldEdge.weWrap && Gear.Target.X === NoPointX) Gear.FlightTime++
  }
  HedgehogChAngle(HHGear)
  const nd: [hwFloat, hwFloat] = [
    hwMul(SignAs(AngleSin(HHGear.Angle), HHGear.dX), _4),
    hwMul(hwNeg(AngleCos(HHGear.Angle)), _4),
  ]
  if (retarget(Gear, nd[0], nd[1])) {
    updateTarget(Gear, nd[0], nd[1])
    Gear.Timer = iceWaitCollision
    Gear.FlightTime = 0
  } else if (inReach(Gear)) extendBeam(Gear, HHGear, nd)
}

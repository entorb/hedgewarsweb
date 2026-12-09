// Port of uGearsHandlersMess.pas: kamikaze (the hog flies through the land and blows up).

import {
  ClearHitOrder,
  ClearProximityCache,
  DeleteCI,
  RefillProximityCache,
} from "../../collisions.ts"
import {
  cHHRadius,
  EXPLAutoSound,
  gmDestroy,
  gmPrecise,
  gmSwitch,
  gstNoDamage,
} from "../../consts.ts"
import { GetEventString, TEventId } from "../../eventStrings.ts"
import { emit, PlaySound, visualRandom } from "../../events.ts"
import { hwAbs, hwAdd, hwMulI, hwNeg, hwRound, hwSub, SignAs } from "../../fixed.ts"
import { _0_9, _0_45, _2 } from "../../fixedConsts.ts"
import { DrawTunnel } from "../../land/graphics.ts"
import { TSound, TVisualGearType } from "../../types.ts"
import { vars } from "../../variables.ts"
import { AddVisualGear } from "../../visual/visualGears.ts"
import type { TGear } from "../gear.ts"
import { AfterAttack } from "../hedgehog.ts"
import { DeleteGear } from "../list.ts"
import { AmmoShoveCache, CheckGearDrowning, doMakeExplosion } from "../utils.ts"

let upd = 0 // Pascal unit global `upd`: counts the ticks between tunnel/shove updates

// reset by initGears (initEngine) only: the tunnel cadence carries over between attacks, as in Pascal
export function initKamikaze(): void {
  upd = 0
}

const randomTint = (): number =>
  (((visualRandom(210) + 45) << 24) |
    ((visualRandom(210) + 45) << 16) |
    ((visualRandom(210) + 45) << 8) |
    0xff) >>>
  0

// uGearsHandlersMess.pas kamikaze cleanup shared by all exits
function endKamikaze(Gear: TGear): void {
  ClearHitOrder()
  ClearProximityCache()
  DeleteGear(Gear)
}

// doStepKamikazeWork: sparkles in a random tint while the hog flies with "wishes"
function kamikazeSparkles(Gear: TGear): void {
  if ((vars.GameTicks & 1) !== 0) return
  const sparkles = AddVisualGear(hwRound(Gear.X), hwRound(Gear.Y), TVisualGearType.vgtDust, 1)
  if (sparkles === null) return
  sparkles.Tint = randomTint()
  sparkles.Angle = visualRandom(360)
}

// doStepKamikazeWork: hog moves 2 px per tick (or less when the health runs out)
// returns false when the hog drowned
function kamikazeMove(Gear: TGear, HHGear: TGear): boolean {
  let i = 2
  do {
    Gear.X = hwAdd(Gear.X, HHGear.dX)
    Gear.Y = hwAdd(Gear.Y, HHGear.dY)
    HHGear.X = Gear.X
    HHGear.Y = Gear.Y
    if (CheckGearDrowning(HHGear)) return false
    Gear.Damage += 2
    i--
  } while (i !== 0 && Gear.Damage <= Gear.Health)
  return true
}

// doStepKamikazeWork: every 4th tick: shove hogs in the way and dig the tunnel
function kamikazeDig(Gear: TGear, HHGear: TGear): void {
  upd++
  if (upd <= 3) return
  if (Gear.Health < 1500) Gear.Pos = Gear.AdvBounce === 0 ? 2 : 3
  AmmoShoveCache(Gear, Gear.Boom, 40)
  const rects = DrawTunnel(
    hwSub(HHGear.X, hwMulI(HHGear.dX, 10)),
    hwAdd(hwSub(hwSub(HHGear.Y, _2), hwMulI(HHGear.dY, 10)), hwMulI(hwAbs(HHGear.dY), 2)),
    HHGear.dX,
    HHGear.dY,
    20 + cHHRadius * 2,
    cHHRadius * 2 + 7,
  )
  for (const rect of rects) emit({ type: "landChanged", rect })
  upd = 0
}

// doStepKamikazeWork: the hog blows up
function kamikazeExplode(Gear: TGear, HHGear: TGear, hasWishes: boolean): void {
  doMakeExplosion(hwRound(Gear.X), hwRound(Gear.Y), Gear.Boom, Gear.Hedgehog, EXPLAutoSound)
  if (hasWishes) {
    for (let i = 0; i < 32; i++) {
      const sparkles = AddVisualGear(
        hwRound(Gear.X),
        hwRound(Gear.Y),
        TVisualGearType.vgtStraightShot,
      )
      if (sparkles === null) continue
      sparkles.Tint = randomTint()
      sparkles.Angle = visualRandom(360)
      sparkles.dX = 0.001 * visualRandom(200)
      sparkles.dY = 0.001 * visualRandom(200)
      if (visualRandom(2) === 0) sparkles.dX = -sparkles.dX
      if (visualRandom(2) === 0) sparkles.dY = -sparkles.dY
      sparkles.FrameTicks = visualRandom(400) + 250
    }
  }
  const hh = Gear.Hedgehog as NonNullable<TGear["Hedgehog"]>
  emit({ type: "caption", text: GetEventString(TEventId.eidKamikaze, hh.Name) })
  hh.stats.Sacrificed = true
  AfterAttack()
  HHGear.Message |= gmDestroy
  endKamikaze(Gear)
}

// uGearsHandlersMess.pas:3594
function doStepKamikazeWork(Gear: TGear): void {
  vars.AllInactive = false
  const hasWishes = (Gear.Message & (gmPrecise | gmSwitch)) === (gmPrecise | gmSwitch)
  if (hasWishes) Gear.AdvBounce = 1
  const HHGear = (Gear.Hedgehog as NonNullable<TGear["Hedgehog"]>).Gear
  if (HHGear === null) {
    endKamikaze(Gear)
    return
  }
  HHGear.State |= gstNoDamage
  DeleteCI(HHGear)
  Gear.X = HHGear.X
  Gear.Y = HHGear.Y
  if (hasWishes) kamikazeSparkles(Gear)
  if (!kamikazeMove(Gear, HHGear)) {
    AfterAttack()
    endKamikaze(Gear)
    return
  }
  kamikazeDig(Gear, HHGear)
  Gear.Timer++
  if (Gear.Timer % 100 === 0) RefillProximityCache(Gear, 300)
  if (Gear.Health < Gear.Damage) {
    kamikazeExplode(Gear, HHGear, hasWishes)
  } else {
    Gear.Health -= Gear.Damage
    Gear.Damage = 0
  }
}

// uGearsHandlersMess.pas:3719 wait 550 ms for the run-up pose, abort when the hog got hurt
function doStepKamikazeIdle(Gear: TGear): void {
  vars.AllInactive = false
  Gear.Timer--
  const hh = Gear.Hedgehog as NonNullable<TGear["Hedgehog"]>
  const HHGear = hh.Gear
  if (HHGear === null || HHGear.Damage !== 0) {
    if (HHGear !== null) AfterAttack()
    endKamikaze(Gear)
    return
  }
  if (Gear.Timer === 0) {
    Gear.Pos = 1
    PlaySound(TSound.sndKamikaze, hh.Team.voicepack)
    ClearHitOrder()
    RefillProximityCache(Gear, 300)
    Gear.doStep = doStepKamikazeWork
  }
}

// uGearsHandlersMess.pas:3744
export function doStepKamikaze(Gear: TGear): void {
  vars.AllInactive = false
  const HHGear = (Gear.Hedgehog as NonNullable<TGear["Hedgehog"]>).Gear as TGear
  HHGear.dX = Gear.dX
  HHGear.dY = Gear.dY
  Gear.dX = SignAs(_0_45, Gear.dX)
  Gear.dY = hwNeg(_0_9)
  Gear.Timer = 550
  Gear.doStep = doStepKamikazeIdle
}

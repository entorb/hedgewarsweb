// Port of uGearsHandlersMess.pas: pick hammer.
import { DeleteCI, TestCollisionYwithGear } from "../../collisions.ts"
import {
  cHHRadius,
  EXPLDoNotTouchAny,
  EXPLDontDraw,
  EXPLForceDraw,
  EXPLNoDamage,
  EXPLNoGfx,
  gmAttack,
  gmDestroy,
  gmLeft,
  gmRight,
  gstHHDriven,
  gstNoDamage,
  gsttmpFlag,
  lfIndestructible,
  lfLandMask,
} from "../../consts.ts"
import { emit, LoopSound, StopSoundChan, visualRandom } from "../../events.ts"
import { hwAdd, hwNeg, hwRound, hwSub, int2hwFloat, SignAs } from "../../fixed.ts"
import { _0, _0_3, _1_9, _6, cLittle } from "../../fixedConsts.ts"
import { CheckLandValue, DrawHLinesExplosions } from "../../land/graphics.ts"
import { landState } from "../../land/land.ts"
import { GetRandom } from "../../random.ts"
import { TSound, TVisualGearType } from "../../types.ts"
import { vars } from "../../variables.ts"
import { AddVisualGear } from "../../visual/visualGears.ts"
import type { TGear, THedgehog } from "../gear.ts"
import { AfterAttack, doStepHedgehogMoving } from "../hedgehog.ts"
import { DeleteGear } from "../list.ts"
import { doMakeExplosion, SetAllHHToActive, WorldWrap } from "../utils.ts"

const hhGear = (Gear: TGear): TGear => (Gear.Hedgehog as THedgehog).Gear as TGear

const digMask = EXPLNoDamage | EXPLDoNotTouchAny | EXPLNoGfx | EXPLForceDraw

// uGearsHandlersMess.pas doStepPickHammerWork: finished?
function pickHammerDone(Gear: TGear, HH: TGear): boolean {
  return (
    vars.TurnTimeLeft === 0 ||
    Gear.Timer === 0 ||
    (Gear.Message & gmDestroy) !== 0 ||
    (HH.State & gstHHDriven) === 0
  )
}

// uGearsHandlersMess.pas doStepPickHammerWork: every 47th tick dig and step down
function pickHammerDig(Gear: TGear): void {
  const x = hwRound(Gear.X)
  const y = hwRound(Gear.Y)
  const { Land, LAND_WIDTH, LAND_WIDTH_MASK, LAND_HEIGHT_MASK } = landState
  if (
    ((y + 12) & LAND_HEIGHT_MASK) === 0 &&
    (x & LAND_WIDTH_MASK) === 0 &&
    (Land[(y + 12) * LAND_WIDTH + x] as number) > 255
  ) {
    for (let i = 0; i <= 1; i++)
      AddVisualGear(x - 5 + visualRandom(10), y + 12, TVisualGearType.vgtDust)
  }
  let i = x - Gear.Radius - GetRandom(2)
  const ei = x + Gear.Radius + GetRandom(2)
  for (; i <= ei; i++) doMakeExplosion(i, y + 3, 3, Gear.Hedgehog, digMask)
  const nx = hwRound(hwAdd(hwAdd(Gear.X, Gear.dX), SignAs(_6, Gear.dX)))
  if (CheckLandValue(nx, hwRound(hwAdd(Gear.Y, _1_9)), lfIndestructible)) {
    Gear.X = hwAdd(Gear.X, Gear.dX)
    Gear.Y = hwAdd(Gear.Y, _1_9)
  }
  SetAllHHToActive()
}

// uGearsHandlersMess.pas doStepPickHammerWork: gravity / ground contact
function pickHammerFall(Gear: TGear, HH: TGear): void {
  if (TestCollisionYwithGear(Gear, 1) !== 0) {
    Gear.dY = _0
    HH.dX = SignAs(cLittle, HH.dX)
    HH.dY = _0
  } else if (Gear.dY.isNegative && TestCollisionYwithGear(HH, -1) !== 0) {
    Gear.dY = vars.cGravity
    HH.dY = vars.cGravity
  } else {
    if (
      CheckLandValue(
        hwRound(Gear.X),
        hwRound(hwAdd(hwAdd(Gear.Y, Gear.dY), vars.cGravity)),
        lfLandMask,
      )
    ) {
      Gear.dY = hwAdd(Gear.dY, vars.cGravity)
      Gear.Y = hwAdd(Gear.Y, Gear.dY)
    }
    if (hwRound(Gear.Y) > landState.cWaterLine) Gear.Timer = 1
  }
}

// uGearsHandlersMess.pas doStepPickHammerWork: key handling
function pickHammerKeys(Gear: TGear): void {
  if ((Gear.Message & gmAttack) !== 0) {
    if ((Gear.State & gsttmpFlag) !== 0) Gear.Timer = 1
  } else if ((Gear.State & gsttmpFlag) === 0) {
    Gear.State |= gsttmpFlag
  }
  if ((Gear.Message & gmLeft) !== 0) {
    Gear.dX = hwNeg(_0_3)
  } else if ((Gear.Message & gmRight) === 0) {
    Gear.dX = _0
  } else {
    Gear.dX = _0_3
  }
}

// uGearsHandlersMess.pas doStepPickHammerWork
export function doStepPickHammerWork(Gear: TGear): void {
  vars.AllInactive = false
  WorldWrap(Gear)
  const HH = hhGear(Gear)
  Gear.Timer--
  if (pickHammerDone(Gear, HH)) {
    StopSoundChan(Gear.SoundChannel)
    DeleteGear(Gear)
    AfterAttack()
    doStepHedgehogMoving(HH) // for gfInfAttack
    return
  }
  if (Gear.Timer % 33 === 0) {
    HH.State |= gstNoDamage
    doMakeExplosion(hwRound(Gear.X), hwRound(Gear.Y) + 7, Gear.Boom, Gear.Hedgehog, EXPLDontDraw)
    HH.State &= ~gstNoDamage
  }
  if (Gear.Timer % 47 === 0) pickHammerDig(Gear)
  pickHammerFall(Gear, HH)
  Gear.X = hwAdd(Gear.X, HH.dX)
  if (CheckLandValue(hwRound(Gear.X), hwRound(Gear.Y) - cHHRadius, lfLandMask)) {
    HH.X = Gear.X
    HH.Y = hwSub(Gear.Y, int2hwFloat(cHHRadius))
  }
  pickHammerKeys(Gear)
}

// uGearsHandlersMess.pas doStepPickHammer
export function doStepPickHammer(Gear: TGear): void {
  const HH = hhGear(Gear)
  const ar: { Left: number; Right: number }[] = []
  for (let y = hwRound(Gear.Y) - cHHRadius * 2; y < hwRound(Gear.Y); y += 2) {
    const Left = hwRound(Gear.X) - Gear.Radius - GetRandom(2)
    const Right = hwRound(Gear.X) + Gear.Radius + GetRandom(2)
    ar.push({ Left, Right })
  }
  emit({
    type: "landChanged",
    rect: DrawHLinesExplosions(ar, 3, hwRound(Gear.Y) - cHHRadius * 2, 2, ar.length - 1),
  })
  Gear.dY = HH.dY
  DeleteCI(HH)
  Gear.SoundChannel = LoopSound(TSound.sndPickhammer)
  doStepPickHammerWork(Gear)
  Gear.doStep = doStepPickHammerWork
}

import {
  cBlowTorchC,
  cHHRadius,
  cHHStepTicks,
  gmAttack,
  gmDown,
  gmLeft,
  gmRight,
  gmUp,
  gstAttacking,
  gstHHDriven,
  gstMoving,
  gstNoDamage,
  gstNotKickable,
  lfIndestructible,
} from "../../consts.ts"
import { emit, LoopSound, StopSoundChan } from "../../events.ts"
import {
  AngleCos,
  AngleSin,
  hwAbs,
  hwAdd,
  hwDiv,
  type hwFloat,
  hwMul,
  hwMulI,
  hwNeg,
  hwRound,
  hwSub,
  int2hwFloat,
  SignAs,
} from "../../fixed.ts"
import { _0_5, _1, _6 } from "../../fixedConsts.ts"
import { CheckLandValue, DrawTunnel } from "../../land/graphics.ts"
import { TSound } from "../../types.ts"
import { vars } from "../../variables.ts"
import type { TGear, THedgehog } from "../gear.ts"
import { AfterAttack, doStepHedgehogMoving, HedgehogChAngle, HedgehogStep } from "../hedgehog.ts"
import { DeleteGear } from "../list.ts"
import { AmmoShove, WorldWrap } from "../utils.ts"

const hhGear = (Gear: TGear): TGear => (Gear.Hedgehog as THedgehog).Gear as TGear

function tunnel(
  X: hwFloat,
  Y: hwFloat,
  v: { dX: hwFloat; dY: hwFloat },
  ticks: number,
  hw: number,
) {
  for (const rect of DrawTunnel(X, Y, v.dX, v.dY, ticks, hw)) emit({ type: "landChanged", rect })
}

// uGearsHandlersMess.pas:1850 tunnel start Y of the blow torch
const torchY = (Gear: TGear, baseY: hwFloat): hwFloat =>
  hwSub(
    hwSub(hwAdd(baseY, hwMulI(Gear.dY, cHHRadius)), _1),
    hwMul(
      hwMul(hwDiv(hwAbs(Gear.dX), hwAdd(hwAbs(Gear.dX), hwAbs(Gear.dY))), _0_5),
      int2hwFloat(7),
    ),
  )

// uGearsHandlersMess.pas doStepBlowTorch(Work): direction from the hog's angle
function torchAim(Gear: TGear, HH: TGear): void {
  Gear.dX = SignAs(hwMul(AngleSin(HH.Angle), _0_5), Gear.dX)
  Gear.dY = hwMul(AngleCos(HH.Angle), hwNeg(_0_5))
}

// uGearsHandlersMess.pas doStepBlowTorchWork: one hog step every cHHStepTicks
function torchStep(Gear: TGear, HH: TGear): void {
  const msg = HH.Message & (gmAttack | gmUp | gmDown)
  HH.Message = msg | (Gear.dX.isNegative ? gmLeft : gmRight)
  if ((HH.State & gstMoving) === 0) {
    HH.State &= ~gstAttacking
    const prevX = hwRound(HH.X)
    const open = () =>
      CheckLandValue(hwRound(hwAdd(HH.X, SignAs(_6, HH.dX))), hwRound(HH.Y), lfIndestructible)
    if (prevX === hwRound(HH.X) && open()) HedgehogStep(HH)
    if (prevX === hwRound(HH.X) && open()) HH.X = hwAdd(HH.X, SignAs(_1, HH.dX))
    HH.State |= gstAttacking
  }
  vars.BTSteps++
  if (vars.BTSteps === 7) {
    vars.BTSteps = 0
    const r = int2hwFloat(cHHRadius + cBlowTorchC)
    const nx = hwRound(hwAdd(hwAdd(HH.X, hwMul(Gear.dX, r)), SignAs(_6, Gear.dX)))
    const ny = hwRound(hwAdd(HH.Y, hwMul(Gear.dY, r)))
    if (CheckLandValue(nx, ny, lfIndestructible)) {
      Gear.X = hwAdd(HH.X, hwMul(Gear.dX, r))
      Gear.Y = hwAdd(HH.Y, hwMul(Gear.dY, r))
    }
    HH.State |= gstNoDamage
    AmmoShove(Gear, Gear.Boom, 15)
    HH.State &= ~gstNoDamage
  }
}

// uGearsHandlersMess.pas doStepBlowTorchWork
export function doStepBlowTorchWork(Gear: TGear): void {
  vars.AllInactive = false
  WorldWrap(Gear)
  Gear.Timer--
  if ((Gear.Hedgehog as THedgehog).Gear === null) {
    StopSoundChan(Gear.SoundChannel)
    DeleteGear(Gear)
    AfterAttack()
    return
  }
  const HH = hhGear(Gear)
  HedgehogChAngle(HH)
  let b = false
  if (Math.abs(HH.Angle - vars.BTPrevAngle) > 7) {
    torchAim(Gear, HH)
    vars.BTPrevAngle = HH.Angle
    b = true
  }
  if ((HH.State & gstMoving) !== 0) {
    doStepHedgehogMoving(HH)
    if ((HH.State & gstHHDriven) === 0) Gear.Timer = 0
  }
  if (Gear.Timer % cHHStepTicks === 0) {
    b = true
    torchStep(Gear, HH)
  }
  if (b)
    tunnel(
      hwAdd(HH.X, hwMulI(Gear.dX, cHHRadius)),
      torchY(Gear, HH.Y),
      Gear,
      cHHStepTicks,
      cHHRadius * 2 + 7,
    )
  if (vars.TurnTimeLeft === 0 || Gear.Timer === 0 || (HH.Message & gmAttack) !== 0) {
    StopSoundChan(Gear.SoundChannel)
    HH.Message = 0
    HH.State &= ~gstNotKickable
    DeleteGear(Gear)
    AfterAttack()
  }
}

// uGearsHandlersMess.pas doStepBlowTorch
export function doStepBlowTorch(Gear: TGear): void {
  vars.BTPrevAngle = 0x7f_ff_ff_ff
  vars.BTSteps = 0
  const HH = hhGear(Gear)
  HedgehogChAngle(HH)
  torchAim(Gear, HH)
  tunnel(HH.X, torchY(Gear, HH.Y), Gear, cHHStepTicks, cHHRadius * 2 + 7)
  HH.Message = 0
  HH.State |= gstNotKickable
  Gear.SoundChannel = LoopSound(TSound.sndBlowTorch)
  Gear.doStep = doStepBlowTorchWork
}

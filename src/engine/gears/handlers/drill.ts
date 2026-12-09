// Port of uGearsHandlersMess.pas: drill rocket.
import {
  CheckGearsCollision,
  TestCollisionXwithGear,
  TestCollisionYwithGear,
} from "../../collisions.ts"
import {
  EXPLAutoSound,
  gfMoreWind,
  gstCollision,
  gsttmpFlag,
  lfIndestructible,
  lfObjMask,
} from "../../consts.ts"
import { emit, LoopSound, StopSoundChan } from "../../events.ts"
import {
  Distance,
  hwAdd,
  hwDiv,
  type hwFloat,
  hwMul,
  hwMulI,
  hwRound,
  hwSign,
} from "../../fixed.ts"
import { _0_5, _20 } from "../../fixedConsts.ts"
import { CheckLandValue, DrawTunnel } from "../../land/graphics.ts"
import { landState } from "../../land/land.ts"
import { TSound, TVisualGearType } from "../../types.ts"
import { vars } from "../../variables.ts"
import { AddVisualGear } from "../../visual/visualGears.ts"
import type { TGear } from "../gear.ts"
import { DeleteGear } from "../list.ts"
import { CheckGearDrowning, doMakeExplosion, WorldWrap } from "../utils.ts"
import { doStepFallingGear } from "./falling.ts"

function tunnel(
  X: hwFloat,
  Y: hwFloat,
  v: { dX: hwFloat; dY: hwFloat },
  ticks: number,
  hw: number,
) {
  for (const rect of DrawTunnel(X, Y, v.dX, v.dY, ticks, hw)) emit({ type: "landChanged", rect })
}

// uGearsHandlersMess.pas:4196 doStepDrillDrilling: explode or exit conditions
function drillEnded(Gear: TGear, hit: boolean): boolean {
  const free =
    TestCollisionYwithGear(Gear, hwSign(Gear.dY)) === 0 &&
    TestCollisionXwithGear(Gear, hwSign(Gear.dX)) === 0
  return (
    Gear.Timer === 0 ||
    hit ||
    ((Gear.State & gsttmpFlag) === 0 && free) ||
    !CheckLandValue(hwRound(Gear.X), hwRound(Gear.Y), lfIndestructible)
  )
}

// uGearsHandlersMess.pas:4196 doStepDrillDrilling
export function doStepDrillDrilling(Gear: TGear): void {
  WorldWrap(Gear)
  vars.AllInactive = false
  if (Gear.Timer > 0 && Gear.Timer % 10 !== 0) {
    Gear.Timer--
    return
  }
  tunnel(Gear.X, Gear.Y, Gear, 2, 6)
  Gear.X = hwAdd(Gear.X, Gear.dX)
  Gear.Y = hwAdd(Gear.Y, Gear.dY)
  if (Gear.Timer % 30 === 0) {
    AddVisualGear(
      hwRound(hwAdd(Gear.X, hwMul(_20, Gear.dX))),
      hwRound(hwAdd(Gear.Y, hwMul(_20, Gear.dY))),
      TVisualGearType.vgtDust,
    )
  }
  if (CheckGearDrowning(Gear)) {
    StopSoundChan(Gear.SoundChannel)
    return
  }
  const tempColl = Gear.CollisionMask
  Gear.CollisionMask = lfObjMask
  let hit = false
  if (
    TestCollisionYwithGear(Gear, hwSign(Gear.dY)) !== 0 ||
    TestCollisionXwithGear(Gear, hwSign(Gear.dX)) !== 0 ||
    vars.GameTicks > Gear.FlightTime
  ) {
    hit = CheckGearsCollision(Gear).Count !== 0
  }
  Gear.CollisionMask = tempColl
  if (drillEnded(Gear, hit)) {
    StopSoundChan(Gear.SoundChannel)
    doMakeExplosion(hwRound(Gear.X), hwRound(Gear.Y), Gear.Boom, Gear.Hedgehog, EXPLAutoSound)
    DeleteGear(Gear)
    return
  }
  if (
    TestCollisionYwithGear(Gear, hwSign(Gear.dY)) === 0 &&
    TestCollisionXwithGear(Gear, hwSign(Gear.dX)) === 0
  ) {
    StopSoundChan(Gear.SoundChannel)
    Gear.Tag = 1
    Gear.AdvBounce = 50
    Gear.doStep = doStepDrill
  }
  Gear.Timer--
}

// uGearsHandlersMess.pas:4251 doStepDrill: contact with ground or hog
function drillHit(Gear: TGear, old: { dX: hwFloat; dY: hwFloat; X: hwFloat; Y: hwFloat }): boolean {
  Gear.dX = old.dX
  Gear.dY = old.dY
  Gear.X = old.X
  Gear.Y = old.Y
  const t = vars.GameTicks > Gear.FlightTime ? CheckGearsCollision(Gear) : null
  if (t === null || t.Count === 0) {
    const t2 = hwDiv(_0_5, Distance(Gear.dX, Gear.dY))
    Gear.dX = hwMul(Gear.dX, t2)
    Gear.dY = hwMul(Gear.dY, t2)
  } else {
    doMakeExplosion(hwRound(Gear.X), hwRound(Gear.Y), Gear.Boom, Gear.Hedgehog, EXPLAutoSound)
    DeleteGear(Gear)
    return true
  }
  Gear.X = hwAdd(Gear.X, hwMulI(Gear.dX, 4))
  Gear.Y = hwAdd(Gear.Y, hwMulI(Gear.dY, 4))
  Gear.SoundChannel = LoopSound(TSound.sndDrillRocket)
  Gear.Pos = 1
  Gear.doStep = doStepDrillDrilling
  if ((Gear.State & gsttmpFlag) !== 0) Gear.RenderTimer = true
  if (Gear.Timer > 0) Gear.Timer--
  return false
}

// uGearsHandlersMess.pas:4251 doStepDrill
export function doStepDrill(Gear: TGear): void {
  vars.AllInactive = false
  if ((Gear.State & gsttmpFlag) === 0 && (landState.GameFlags & gfMoreWind) === 0) {
    Gear.dX = hwAdd(Gear.dX, vars.cWindSpeed)
  }
  const old = { dX: Gear.dX, dY: Gear.dY, X: Gear.X, Y: Gear.Y }
  doStepFallingGear(Gear)
  if ((vars.GameTicks & 0x3f) === 0) {
    AddVisualGear(hwRound(Gear.X), hwRound(Gear.Y), TVisualGearType.vgtSmokeTrace)
  }
  if ((Gear.State & gstCollision) !== 0) {
    drillHit(Gear, old)
  } else if ((Gear.State & gsttmpFlag) !== 0 && Gear.Tag !== 0) {
    if (Gear.Timer > 0) {
      Gear.Timer--
    } else {
      doMakeExplosion(hwRound(Gear.X), hwRound(Gear.Y), Gear.Boom, Gear.Hedgehog, EXPLAutoSound)
      DeleteGear(Gear)
    }
  }
}

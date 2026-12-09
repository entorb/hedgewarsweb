// Port of uGearsHandlersMess.pas: doStepFlame (flames from barrels, cases, napalm, molotov, flamethrower).
import { CheckCoordInWater, TestCollisionYwithGear } from "../../collisions.ts"
import {
  EXPLDoNotTouchAny,
  EXPLNoDamage,
  EXPLNoGfx,
  gfSolidLand,
  gsttmpFlag,
  lfIce,
} from "../../consts.ts"
import { PlaySound, visualRandom } from "../../events.ts"
import {
  Distance,
  hw,
  hwAbs,
  hwAdd,
  hwDiv,
  type hwFloat,
  hwGt,
  hwMul,
  hwMulI,
  hwRound,
  hwSign,
  hwSub,
} from "../../fixed.ts"
import { _0_2, _0_01, _0_995, _1_9, _2, _6 } from "../../fixedConsts.ts"
import { landState } from "../../land/land.ts"
import { GetRandom } from "../../random.ts"
import { TSound, TVisualGearType, TWorldEdge } from "../../types.ts"
import { vars } from "../../variables.ts"
import { AddVisualGear } from "../../visual/visualGears.ts"
import type { TGear } from "../gear.ts"
import { DeleteGear } from "../list.ts"
import { AmmoShove, doMakeExplosion, WorldWrap } from "../utils.ts"

const EXPLQuiet = EXPLNoDamage | EXPLDoNotTouchAny | EXPLNoGfx

// uGearsHandlersMess.pas:2752 damage pulse: AmmoShove with a fixed upward kick, random side
function flameShove(Gear: TGear, dXFrac: number, Damage: number, Power: number): void {
  Gear.Radius = 7
  const tdX = Gear.dX
  const tdY = Gear.dY
  Gear.dX = hw(GetRandom(2) !== 1, 0, dXFrac)
  Gear.dY = hw(true, 0, 429_496_730)
  AmmoShove(Gear, Damage, Power)
  Gear.dX = tdX
  Gear.dY = tdY
  Gear.Radius = 1
}

function smokePuffs(gX: number, gY: number, count: number): void {
  for (let i = count; i >= 0; i--)
    AddVisualGear(gX - 3 + visualRandom(6), gY - 2, TVisualGearType.vgtSmoke)
}

// uGearsHandlersMess.pas:2797 wind is not applied when it pushes into a bounce edge
function againstBounceEdge(Gear: TGear, tdX: hwFloat): boolean {
  const s = landState
  if (s.WorldEdge !== TWorldEdge.weBounce) return false
  const x = hwRound(hwAdd(Gear.X, tdX))
  return (
    (x - Gear.Radius < s.leftX && hwSign(tdX) === -1) ||
    (x + Gear.Radius > s.rightX && hwSign(tdX) === 1)
  )
}

// uGearsHandlersMess.pas:2774 mid-air movement
function flameMove(Gear: TGear): void {
  if (hwGt(hwAbs(Gear.dX), _2) || hwGt(hwAbs(Gear.dY), _2)) {
    // norm speed vector to length of 2 for fire particles to keep flying in the same direction
    const f = hwDiv(_1_9, Distance(Gear.dX, Gear.dY))
    Gear.dX = hwMul(Gear.dX, f)
    Gear.dY = hwMul(Gear.dY, f)
    return
  }
  if (hwGt(hwAbs(Gear.dX), _0_01)) Gear.dX = hwMul(Gear.dX, _0_995)
  Gear.dY = hwAdd(Gear.dY, vars.cGravity)
  if (hwGt(hwAbs(Gear.dY), _0_2)) Gear.dY = hwMul(Gear.dY, _0_995)
  const tdX = hwAdd(Gear.dX, hwMulI(vars.cWindSpeed, 640))
  Gear.X = hwAdd(Gear.X, againstBounceEdge(Gear, tdX) ? Gear.dX : tdX)
  Gear.Y = hwAdd(Gear.Y, Gear.dY)
}

// uGearsHandlersMess.pas:2744 flame in mid-air; true = deleted
function flameInAir(Gear: TGear): boolean {
  vars.AllInactive = false
  // deals damage in mid-air only if FlightTime = 0 (scripts)
  if ((vars.GameTicks & 0xf) === 0 && Gear.FlightTime === 0)
    flameShove(Gear, 120_000_000, Gear.Boom, 125)
  if (vars.GameTicks % 100 === 0) {
    const vgt = AddVisualGear(hwRound(Gear.X), hwRound(Gear.Y), TVisualGearType.vgtFire, gsttmpFlag)
    if (vgt) {
      vgt.dX = 0
      vgt.dY = 0
      vgt.FrameTicks = Math.trunc(1800 / ((Gear.Tag % 3) + 2))
    }
  }
  flameMove(Gear)
  const gX = hwRound(Gear.X)
  const gY = hwRound(Gear.Y)
  if (!CheckCoordInWater(gX, gY)) return false
  for (let i = 0; i <= 3; i++)
    AddVisualGear(gX - 8 + visualRandom(16), gY - 8 + visualRandom(16), TVisualGearType.vgtSteam)
  PlaySound(TSound.sndVaporize)
  DeleteGear(Gear)
  return true
}

// uGearsHandlersMess.pas:2817 extinguish on ice; true = deleted
function flameOnIce(Gear: TGear, landPixel: number): boolean {
  Gear.Y = hwAdd(Gear.Y, _6)
  if ((landPixel & lfIce) !== 0 || (TestCollisionYwithGear(Gear, 1) & lfIce) !== 0) {
    const gX = hwRound(Gear.X)
    const gY = hwRound(Gear.Y) - 6
    doMakeExplosion(gX, gY, 4, Gear.Hedgehog, EXPLQuiet)
    PlaySound(TSound.sndVaporize)
    AddVisualGear(gX - 3 + visualRandom(6), gY - 2, TVisualGearType.vgtSteam)
    DeleteGear(Gear)
    return true
  }
  Gear.Y = hwSub(Gear.Y, _6)
  return false
}

// uGearsHandlersMess.pas:2867 normal flame burns down quickly, must be gone before the turn ends
function flameBurnNormal(Gear: TGear): void {
  const gX = hwRound(Gear.X)
  const gY = hwRound(Gear.Y)
  if ((vars.GameTicks & 1) === 0) flameShove(Gear, 214_748_365, Gear.Boom * 3, 100)
  else if ((vars.GameTicks & 3) === 3) doMakeExplosion(gX, gY, Gear.Boom * 4, Gear.Hedgehog, 0)
  if ((vars.GameTicks & 7) === 0 && visualRandom(2) === 0) smokePuffs(gX, gY, visualRandom(2))
  if (Gear.Health > 0) Gear.Health--
  Gear.Timer = 450 - Gear.Tag * 8 + GetRandom(2)
}

// uGearsHandlersMess.pas:2899 sticky flame burns down slowly and persists between turns
function flameBurnSticky(Gear: TGear): void {
  if ((vars.GameTicks & 0x7_ff) === 0 && (landState.GameFlags & gfSolidLand) === 0) {
    const gX = hwRound(Gear.X)
    const gY = hwRound(Gear.Y)
    doMakeExplosion(gX, gY, 4, Gear.Hedgehog, EXPLQuiet)
    smokePuffs(gX, gY, visualRandom(3))
  }
  Gear.Timer = 100 - Gear.Tag * 3 + GetRandom(2)
  if (Gear.Damage > 3000 + Gear.Tag * 1500) Gear.Health = 0
}

// uGearsHandlersMess.pas:2813 flame on terrain; true = deleted
function flameOnLand(Gear: TGear, landPixel: number, sticky: boolean): boolean {
  if (Gear.Timer === 1 && (vars.GameTicks & 3) === 0 && flameOnIce(Gear, landPixel)) return true
  if (sticky && (vars.GameTicks & 0xf) === 0) flameShove(Gear, 120_000_000, Gear.Boom, 125)
  if (Gear.Timer > 0) {
    Gear.Timer--
    Gear.Damage++
  } else if (sticky) {
    flameBurnSticky(Gear)
  } else {
    flameBurnNormal(Gear)
  }
  return false
}

// uGearsHandlersMess.pas:2920 burnt-out flame
function flameDie(Gear: TGear, sticky: boolean): void {
  const gX = hwRound(Gear.X)
  const gY = hwRound(Gear.Y)
  if (sticky) {
    smokePuffs(gX, gY, visualRandom(3))
  } else if ((vars.GameTicks & 3) === 0 && visualRandom(1) === 0) {
    smokePuffs(gX, gY, visualRandom(2))
  }
  DeleteGear(Gear)
}

// uGearsHandlersMess.pas:2728
export function doStepFlame(Gear: TGear): void {
  WorldWrap(Gear)
  if (Gear.FlightTime > 0) Gear.FlightTime--
  // 2 flame types: normal and sticky
  const sticky = (Gear.State & gsttmpFlag) !== 0
  if (!sticky) vars.AllInactive = false
  const landPixel = TestCollisionYwithGear(Gear, 1)
  const deleted = landPixel === 0 ? flameInAir(Gear) : flameOnLand(Gear, landPixel, sticky)
  if (!deleted && Gear.Health === 0) flameDie(Gear, sticky)
}

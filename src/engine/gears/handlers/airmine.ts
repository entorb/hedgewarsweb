// Port of uGearsHandlersMess.pas: air mine (floats, hunts the nearest hog after the turn).
import { CheckCoordInWater } from "../../collisions.ts"
import {
  EXPLAutoSound,
  gfInfAttack,
  gstAttacking,
  gstChooseTarget,
  gstFrozen,
  gstNoGravity,
  gsttmpFlag,
} from "../../consts.ts"
import { PlaySound, visualRandom } from "../../events.ts"
import {
  Distance,
  hw,
  hwAbs,
  hwAdd,
  type hwFloat,
  hwGt,
  hwLt,
  hwMul,
  hwNeg,
  hwRound,
  hwSqr,
  hwSub,
  int2hwFloat,
} from "../../fixed.ts"
import { _0_1, _0_02, _1 } from "../../fixedConsts.ts"
import { landState } from "../../land/land.ts"
import { EraseLand } from "../../land/placement.ts"
import { TGearType, THogEffect, TSound, TSprite, TVisualGearType, TWorldEdge } from "../../types.ts"
import { vars } from "../../variables.ts"
import { AddVisualGear } from "../../visual/visualGears.ts"
import type { TGear, THedgehog, TTeam } from "../gear.ts"
import { DeleteGear } from "../list.ts"
import { CheckGearNear, doMakeExplosion } from "../utils.ts"
import { doStepFallingGear } from "./falling.ts"

// hwFloat from a QWordValue (Pascal `f.QWordValue:= n`)
const fromQ = (q: number): hwFloat => hw(false, Math.floor(q / 2 ** 32), q >>> 0)

const hasSpeed = (Gear: TGear): boolean => hwGt(hwAdd(hwAbs(Gear.dX), hwAbs(Gear.dY)), _0_02)

// offset (tX, tY) within a diamond of `diamond` and a circle of `r` px
const within = (tX: hwFloat, tY: hwFloat, diamond: number, r = diamond): boolean =>
  tX.Round + tY.Round < diamond && hwRound(hwAdd(hwSqr(tX), hwSqr(tY))) < r * r

// uGearsHandlersMess.pas:2061 frozen: explodes when damaged, else just falls
// shortcut: the frozen sprite pixels (EraseLand, drawn by the ice gun) are not erased; ice gun not ported yet
function frozenAirMine(Gear: TGear): void {
  if (Gear.Damage > 0) {
    doMakeExplosion(hwRound(Gear.X), hwRound(Gear.Y), Gear.Boom, Gear.Hedgehog, EXPLAutoSound)
    // remove the ice block land of the frozen sprite (FrozenAirMine is 32x32)
    if ((Gear.State & gstNoGravity) !== 0) {
      EraseLand(hwRound(Gear.X) - 16, hwRound(Gear.Y) - 16, TSprite.sprFrozenAirMine, 0)
    }
    DeleteGear(Gear)
    return
  }
  if (hasSpeed(Gear) || (vars.GameTicks & 0x3f) === 15) doStepFallingGear(Gear)
}

// uGearsHandlersMess.pas:2085 air drag, drag is higher in water
function applyFriction(Gear: TGear, underwater: boolean): void {
  if (Gear.Pos <= 0) return
  const airFriction = fromQ(2 ** 32 - (underwater ? Gear.Pos * 2 : Gear.Pos))
  Gear.dX = hwMul(Gear.dX, airFriction)
  Gear.dY = hwMul(Gear.dY, airFriction)
}

// uGearsHandlersMess.pas:2112 sparkles (or bubbles under water) while stunned
function stunSparkle(Gear: TGear): void {
  const x = hwRound(Gear.X)
  const y = hwRound(Gear.Y)
  if (CheckCoordInWater(x, y)) {
    AddVisualGear(x - 8 + visualRandom(16), y + 16 + visualRandom(8), TVisualGearType.vgtBubble)
    return
  }
  const sparkle = AddVisualGear(x, y, TVisualGearType.vgtDust, 1)
  if (sparkle === null) return
  sparkle.dX = 0.004 * (visualRandom(100) - 50)
  sparkle.dY = -0.05 + 0.004 * (visualRandom(100) - 50)
  sparkle.Tint = 0xd5_cd_8c_ff
  sparkle.Angle = visualRandom(360)
}

// uGearsHandlersMess.pas:2108 stunned after being shot: no hunting until FlightTime ran down
function stunned(Gear: TGear): void {
  if ((Gear.FlightTime & 0xff) === 0) stunSparkle(Gear)
  Gear.FlightTime--
  if (Gear.FlightTime === 0) {
    Gear.Tag = 0
    Gear.Hedgehog = null
    Gear.State &= ~gstAttacking
    Gear.Timer = Gear.WDTimer
  }
}

// uGearsHandlersMess.pas:2138 the hunted hog, null = none (or it escaped)
function currentTarget(Gear: TGear): TGear | null {
  if (
    vars.TurnTimeLeft === 0 ||
    Gear.Angle === 0 ||
    Gear.Hedgehog === null ||
    Gear.Hedgehog.Gear === null
  ) {
    Gear.Hedgehog = null
    return null
  }
  const targ = Gear.Hedgehog.Gear
  const tX = hwSub(Gear.X, targ.X)
  const tY = hwSub(Gear.Y, targ.Y)
  // allow escaping
  if (vars.GameTicks > Gear.FlightTime + 10_000 || !within(tX, tY, Gear.Angle * 9, Gear.Angle * 6))
    return null
  return targ
}

// uGearsHandlersMess.pas:2162 hunting is off while getting ready, after the turn and in its first 5 s
const huntingDisabled = (Gear: TGear): boolean =>
  vars.ReadyTimeLeft > 0 ||
  vars.TurnTimeLeft === 0 ||
  (vars.TurnTimeLeft < vars.cHedgehogTurnTime &&
    vars.cHedgehogTurnTime - vars.TurnTimeLeft < 5000) ||
  Gear.Angle === 0

// uGearsHandlersMess.pas:2171 is the hog an unfrozen candidate inside the seek radius?
function seekable(Gear: TGear, hh: THedgehog): boolean {
  const tmpG = hh.Gear
  if (tmpG === null || hh.Effects[THogEffect.heFrozen] !== 0) return false
  return (
    Gear.Angle === 0xff_ff_ff_ff || within(hwSub(Gear.X, tmpG.X), hwSub(Gear.Y, tmpG.Y), Gear.Angle)
  )
}

const distTo = (Gear: TGear, t: TGear): number =>
  Distance(hwSub(Gear.X, t.X), hwSub(Gear.Y, t.Y)).Round

// uGearsHandlersMess.pas:2171 pick the nearest unfrozen hog within the seek radius
function seekTarget(Gear: TGear, current: TGear | null): TGear | null {
  Gear.State |= gstChooseTarget
  let targ = current
  let targDist = targ === null ? 0 : distTo(Gear, targ)
  for (let t = 0; t < vars.TeamsCount; t++) {
    for (const hh of (vars.TeamsArray[t] as TTeam).Hedgehogs) {
      if (!seekable(Gear, hh)) continue
      const dist = distTo(Gear, hh.Gear as TGear)
      if (targ === null || dist < targDist) {
        targDist = dist
        Gear.Hedgehog = hh
        targ = hh.Gear
      }
    }
  }
  if (targ !== null) Gear.FlightTime = vars.GameTicks + 5000
  return targ
}

// uGearsHandlersMess.pas:2218 accelerate towards the target (adds on purpose), the short way round on wrap maps
function trackTarget(Gear: TGear, targ: TGear, underwater: boolean): void {
  const ts = fromQ(underwater ? Math.floor(Gear.Power / 2) : Gear.Power)
  const wrap = landState.WorldEdge === TWorldEdge.weWrap
  const { leftX, rightX } = landState
  const l = int2hwFloat(leftX)
  const r = int2hwFloat(rightX)
  if (hwLt(Gear.X, targ.X) && hwLt(Gear.dX, _0_1)) {
    const viaEdge = wrap && hwGt(hwSub(targ.X, Gear.X), hwAdd(hwSub(Gear.X, l), hwSub(r, targ.X)))
    Gear.dX = viaEdge ? hwSub(Gear.dX, ts) : hwAdd(Gear.dX, ts)
  } else if (hwGt(Gear.X, targ.X) && hwGt(Gear.dX, hwNeg(_0_1))) {
    const viaEdge = wrap && hwGt(hwSub(Gear.X, targ.X), hwAdd(hwSub(targ.X, l), hwSub(r, Gear.X)))
    Gear.dX = viaEdge ? hwAdd(Gear.dX, ts) : hwSub(Gear.dX, ts)
  }
  if (hwLt(Gear.Y, targ.Y) && hwLt(Gear.dY, _0_1)) Gear.dY = hwAdd(Gear.dY, ts)
  else if (hwGt(Gear.Y, targ.Y) && hwGt(Gear.dY, hwNeg(_0_1))) Gear.dY = hwSub(Gear.dY, ts)
}

// is a hog (the target, else any hog when hunting is on) inside the blast radius?
function hogInReach(Gear: TGear, targ: TGear | null): boolean {
  if (targ !== null) {
    return within(hwSub(Gear.X, targ.X), hwSub(Gear.Y, targ.Y), Gear.Boom)
  }
  return Gear.Angle > 0 && CheckGearNear(Gear, TGearType.gtHedgehog, Gear.Boom, Gear.Boom) !== null
}

// uGearsHandlersMess.pas:2282 attack countdown; at 0 explode if a hog is still close, else disarm. true = exploded
function countdown(Gear: TGear, targ: TGear | null): boolean {
  vars.AllInactive = false
  if ((Gear.Timer & 0xff) === 0) PlaySound(TSound.sndMineTick)
  if (Gear.Timer === 0) {
    if (hogInReach(Gear, targ)) {
      Gear.Hedgehog = vars.CurrentHedgehog
      const keepFollow = vars.FollowGear
      doMakeExplosion(hwRound(Gear.X), hwRound(Gear.Y), Gear.Boom, Gear.Hedgehog, EXPLAutoSound)
      // only the tracked-target branch restores the camera
      if (targ !== null) vars.FollowGear = keepFollow
      DeleteGear(Gear)
      return true
    }
    Gear.State &= ~gstAttacking
    Gear.Timer = Gear.WDTimer
  }
  if (Gear.Timer > 0) Gear.Timer--
  return false
}

// uGearsHandlersMess.pas:2257 idle: every 32 ticks (per gear) check whether a hog is close
function armCheck(Gear: TGear, targ: TGear | null): void {
  if (((vars.GameTicks + Gear.uid) & 0x1f) === 0 && hogInReach(Gear, targ)) {
    Gear.State |= gstAttacking
  }
}

// uGearsHandlersMess.pas:2105 not armed yet: arms when the turn is over; returns after that
function activate(Gear: TGear): void {
  if (
    vars.TurnTimeLeft === 0 ||
    ((landState.GameFlags & gfInfAttack) !== 0 && vars.GameTicks > Gear.FlightTime) ||
    vars.CurrentHedgehog?.Gear == null
  ) {
    Gear.FlightTime = vars.GameTicks
    Gear.State |= gsttmpFlag
    Gear.Hedgehog = null
  }
}

// uGearsHandlersMess.pas:2061
export function doStepAirMine(Gear: TGear): void {
  Gear.RenderTimer = (Gear.State & (gstFrozen | gstAttacking)) === 0
  if ((Gear.State & gstFrozen) !== 0) {
    frozenAirMine(Gear)
    return
  }
  const underwater = CheckCoordInWater(hwRound(Gear.X), hwRound(Gear.Y) + Gear.Radius)
  applyFriction(Gear, underwater)
  if (hasSpeed(Gear) || (vars.GameTicks & 0x3f) === 15) doStepFallingGear(Gear)
  if (vars.TurnTimeLeft === 0 && hasSpeed(Gear)) vars.AllInactive = false
  if ((Gear.State & gsttmpFlag) === 0) {
    activate(Gear)
    return
  }
  if (Gear.Tag !== 0) {
    stunned(Gear)
    return
  }
  let targ = currentTarget(Gear)
  if (huntingDisabled(Gear)) {
    Gear.State &= ~gstChooseTarget
  } else if (
    (Gear.State & gstAttacking) === 0 &&
    (vars.GameTicks & 0xff) === 17 &&
    vars.GameTicks > Gear.FlightTime
  ) {
    targ = seekTarget(Gear, targ)
  }
  if (targ === null) Gear.Hedgehog = null
  else trackTarget(Gear, targ, underwater)
  if ((Gear.State & gstAttacking) === 0) armCheck(Gear, targ)
  else countdown(Gear, targ)
}

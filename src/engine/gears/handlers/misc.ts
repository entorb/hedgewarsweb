// Port of uGearsHandlersMess.pas: doStepActionTimer, doStepGenericFaller, doStepMine, doStepCase.
import { AddCI, DeleteCI, TestCollisionYwithGear } from "../../collisions.ts"
import {
  cBarrelHealth,
  cMinPlayWidth,
  EXPLAutoSound,
  gfInfAttack,
  gmDestroy,
  gmHJump,
  gmLJump,
  gstAttacking,
  gstCollision,
  gstDrowning,
  gstFrozen,
  gstMoving,
  gsttmpFlag,
  gstWait,
} from "../../consts.ts"
import { emit, PlaySound } from "../../events.ts"
import {
  AngleCos,
  AngleSin,
  hwAbs,
  hwAdd,
  type hwFloat,
  hwGt,
  hwLt,
  hwMul,
  hwNeg,
  hwRound,
  hwSub,
  int2hwFloat,
  isZero,
} from "../../fixed.ts"
import { _0, _0_2, _0_4, _0_5, _0_03, _0_001, _1, _50, _70, _90, _360 } from "../../fixedConsts.ts"
import { landState } from "../../land/land.ts"
import { GetRandom, GetRandomf } from "../../random.ts"
import { TargetHit } from "../../stats.ts"
import { TGameState, TGearType, TSound, TWorldEdge } from "../../types.ts"
import { vars } from "../../variables.ts"
import type { TGear } from "../gear.ts"
import { AddGear, DeleteGear } from "../list.ts"
import {
  CalcRotationDirAngle,
  CheckGearDrowning,
  CheckGearNear,
  doMakeExplosion,
  SetAllHHToActive,
  SetAllToActive,
} from "../utils.ts"
import { doStepFallingGear } from "./falling.ts"

// uGearsHandlersMess.pas:1681
export function doStepActionTimer(Gear: TGear): void {
  Gear.Timer = (Gear.Timer - 1) >>> 0
  if (Gear.Kind === TGearType.gtATStartGame) {
    vars.AllInactive = false
    if (Gear.Timer === 0) emit({ type: "caption", text: "Let's fight!" })
  } else if (Gear.Kind === TGearType.gtATFinishGame) {
    vars.AllInactive = false
    if (Gear.Timer === 0) vars.GameState = TGameState.gsExit
  }
  if (Gear.Timer === 0) DeleteGear(Gear)
}

function respawnFaller(Gear: TGear): void {
  const s = landState
  Gear.X = int2hwFloat(GetRandom(s.rightX - s.leftX) + s.leftX)
  Gear.Y = int2hwFloat(GetRandom(s.LAND_HEIGHT - s.topY) + s.topY)
  Gear.dX = hwSub(_90, hwMul(GetRandomf(), _360))
  Gear.dY = hwSub(_90, hwMul(GetRandomf(), _360))
}

// uGearsHandlersMess.pas:6819
export function doStepGenericFaller(Gear: TGear): void {
  if (Gear.Timer < 0xff_ff_ff_ff) {
    if (Gear.Timer > 0) Gear.Timer--
    else {
      DeleteGear(Gear)
      return
    }
  }
  if ((Gear.State & gsttmpFlag) === 0 && (vars.GameTicks & 7) !== 0) return
  doStepFallingGear(Gear)
  const s = landState
  const x = hwRound(Gear.X)
  // Pascal precedence: (Tag = 1 and tick and x < leftX) or x > rightX or y < topY
  if (
    (Gear.Tag === 1 && (vars.GameTicks & 0xff) === 0 && x < s.leftX) ||
    x > s.rightX ||
    hwRound(Gear.Y) < s.topY
  )
    respawnFaller(Gear)
}

// uGearsHandlersMess.pas:1986 dud mine (Health 0): impact damage and delayed explosion
function dudMine(Gear: TGear, dxdy: hwFloat): boolean {
  if (hwGt(dxdy, _0_4) && (Gear.State & gstCollision) !== 0)
    Gear.Damage += hwRound(hwMul(dxdy, _50))
  if (Gear.Damage > 35) {
    doMakeExplosion(hwRound(Gear.X), hwRound(Gear.Y), Gear.Boom, Gear.Hedgehog, EXPLAutoSound)
    DeleteGear(Gear)
    return true
  }
  return false
}

// uGearsHandlersMess.pas:2017 armed mine ticking; returns true when the step must end
function armedMine(Gear: TGear): boolean {
  vars.AllInactive = false
  if (Gear.Tag === 1 && Gear.Timer === 0) {
    if (vars.GameTicks % 2 === 0) GetRandom(2)
    if (vars.GameTicks % 3 === 0) GetRandom(2)
    Gear.Timer = GetRandom(51) * 100
    Gear.Tag = 0
  }
  if ((Gear.Timer & 0xff) === 0) PlaySound(TSound.sndMineTick)
  if (Gear.Timer === 0) {
    if (
      (Gear.State & gstWait) !== 0 ||
      vars.cMineDudPercent === 0 ||
      GetRandom(100) > vars.cMineDudPercent
    ) {
      doMakeExplosion(hwRound(Gear.X), hwRound(Gear.Y), Gear.Boom, Gear.Hedgehog, EXPLAutoSound)
      DeleteGear(Gear)
    } else {
      PlaySound(TSound.sndVaporize)
      Gear.Health = 0
      Gear.Damage = 0
      Gear.State &= ~gstAttacking
    }
    return true
  }
  Gear.Timer--
  return false
}

// uGearsHandlersMess.pas:1964 movement part
function mineMove(Gear: TGear): void {
  if ((Gear.State & gstMoving) !== 0) {
    DeleteCI(Gear)
    doStepFallingGear(Gear)
    if ((Gear.State & gstMoving) === 0) {
      AddCI(Gear)
      Gear.dX = _0
      Gear.dY = _0
    }
    CalcRotationDirAngle(Gear)
    vars.AllInactive = false
  } else if ((vars.GameTicks & 0x3f) === 25) {
    doStepFallingGear(Gear)
  }
}

// uGearsHandlersMess.pas:1964 armed mine: wait for a hedgehog, then count down
function mineArmed(Gear: TGear): void {
  if ((Gear.State & gstAttacking) === 0) {
    if (
      (vars.GameTicks & 0x1f) === 0 &&
      CheckGearNear(Gear, TGearType.gtHedgehog, 46, 32) !== null
    ) {
      Gear.State |= gstAttacking
    }
  } else {
    armedMine(Gear)
  }
}

// uGearsHandlersMess.pas:1964
export function doStepMine(Gear: TGear): void {
  const dxdy = hwAdd(hwAbs(Gear.dX), hwAbs(Gear.dY))
  Gear.RenderTimer =
    (Gear.State & gstFrozen) === 0 && (Gear.State & gstAttacking) === 0 && Gear.Health !== 0
  mineMove(Gear)
  if (Gear.Health === 0 && dudMine(Gear, dxdy)) return
  if ((Gear.State & gsttmpFlag) !== 0 && Gear.Health !== 0) {
    mineArmed(Gear)
  } else if (
    (Gear.State & gsttmpFlag) === 0 &&
    (vars.TurnTimeLeft === 0 ||
      ((landState.GameFlags & gfInfAttack) !== 0 && vars.GameTicks > Gear.FlightTime) ||
      Gear.Hedgehog?.Gear == null)
  ) {
    Gear.State |= gsttmpFlag
  }
}

// uGearsHandlersMess.pas:4153
export function doStepWaterUp(Gear: TGear): void {
  const s = landState
  if (Gear.Tag === 0 || s.cWaterLine === 0) {
    DeleteGear(Gear)
    return
  }
  vars.AllInactive = false
  Gear.Timer++
  if (Gear.Timer === 17) Gear.Timer = 0
  else return
  const { Land, LAND_WIDTH, LAND_HEIGHT } = s
  if (s.WorldEdge === TWorldEdge.weSea && s.playWidth > cMinPlayWidth) {
    s.leftX++
    s.rightX--
    s.playWidth -= 2
    for (let i = 0; i < LAND_HEIGHT; i++) {
      Land[i * LAND_WIDTH + s.leftX] = 0
      Land[i * LAND_WIDTH + s.rightX] = 0
    }
  }
  if (s.cWaterLine > 0) {
    s.cWaterLine--
    Land.fill(0, s.cWaterLine * LAND_WIDTH, (s.cWaterLine + 1) * LAND_WIDTH)
    SetAllToActive()
  }
  Gear.Tag--
}

// uGearsHandlersMess.pas:2457 destroyed case/target/barrel
function destroyCase(Gear: TGear): void {
  const x = hwRound(Gear.X)
  const y = hwRound(Gear.Y)
  const hog = Gear.Hedgehog
  if (Gear.Kind === TGearType.gtCase) {
    doMakeExplosion(x, y, Gear.Boom, hog, EXPLAutoSound)
    for (let i = 0; i <= 63; i++) AddGear(x, y, TGearType.gtFlame, 0, _0, _0, 0)
  } else if (Gear.Kind === TGearType.gtTarget) TargetHit()
  else if (Gear.Kind === TGearType.gtExplosives) {
    doMakeExplosion(x, y, Gear.Boom, hog, EXPLAutoSound)
    for (let i = 0; i <= 31; i++) {
      const dX = hwMul(hwMul(AngleCos(i * 64), _0_5), hwAdd(GetRandomf(), _1))
      const dY = hwMul(hwMul(AngleSin(i * 64), _0_5), hwAdd(GetRandomf(), _1))
      AddGear(x, y, TGearType.gtFlame, 0, dX, dY, 0)
      AddGear(x, y, TGearType.gtFlame, gsttmpFlag, hwNeg(dX), hwNeg(dY), 0)
    }
  }
  DeleteGear(Gear)
}

// uGearsHandlersMess.pas:2584 ground impact of a falling case/barrel
function caseBounce(Gear: TGear): void {
  if (hwGt(Gear.dY, _0_2) && Gear.Kind === TGearType.gtExplosives) {
    Gear.Damage += hwRound(hwMul(Gear.dY, _70))
  }
  Gear.dY = hwMul(hwNeg(Gear.dY), Gear.Elasticity)
  if (hwGt(Gear.dY, hwNeg(_0_001))) {
    Gear.dY = _0
  } else if (hwLt(Gear.dY, hwNeg(_0_03))) {
    PlaySound(Gear.ImpactSound)
  }
}

// uGearsHandlersMess.pas:2584 falling case/barrel
function caseFall(Gear: TGear): void {
  vars.AllInactive = false
  Gear.dY = hwAdd(Gear.dY, vars.cGravity)
  if (
    (!Gear.dY.isNegative && TestCollisionYwithGear(Gear, 1) !== 0) ||
    (Gear.dY.isNegative && TestCollisionYwithGear(Gear, -1) !== 0)
  )
    Gear.dY = _0
  else Gear.Y = hwAdd(Gear.Y, Gear.dY)
  if (!Gear.dY.isNegative && hwGt(Gear.dY, _0_001)) SetAllHHToActive(false)
  if (!Gear.dY.isNegative && TestCollisionYwithGear(Gear, 1) !== 0) caseBounce(Gear)
  CheckGearDrowning(Gear)
  if ((Gear.State & gstDrowning) !== 0) Gear.RenderHealth = false
}

// uGearsHandlersMess.pas:2434 destroy condition
function caseShouldDestroy(Gear: TGear): boolean {
  return Gear.Kind === TGearType.gtExplosives ? Gear.Health <= 0 : Gear.Damage > 0
}

// uGearsHandlersMess.pas:2434 barrel part, false = stop processing this step
function barrelSettle(Gear: TGear): boolean {
  // shortcut: doStepRollingBarrel (|dX| > 0.15 or falling sideways) is not ported, such barrels
  // settle in place so damage still applies; switch to the rolling handler in Phase 5
  Gear.dX = _0
  Gear.Health -= Gear.Damage
  Gear.Damage = 0
  return true
}

// uGearsHandlersMess.pas:2434 crate spawn timer, false = stop processing this step
function caseSpawnTimer(Gear: TGear): boolean {
  if (Gear.Timer === 500) {
    Gear.Angle = hwRound(Gear.Y)
    Gear.Timer++
  }
  if (Gear.Timer < 1833) Gear.Timer++
  if (Gear.Timer < 1000) {
    vars.AllInactive = false
    return false
  }
  return true
}

// uGearsHandlersMess.pas:2434 (crate spawn animation and rolling barrels arrive with crates in Phase 5)
export function doStepCase(Gear: TGear): void {
  const k = Gear.Kind
  if ((Gear.Message & gmDestroy) !== 0) {
    DeleteGear(Gear)
    SetAllToActive()
    const hg = vars.CurrentHedgehog?.Gear
    if (hg) hg.Message &= ~(gmLJump | gmHJump)
    return
  }
  if (k === TGearType.gtExplosives && Gear.Health < cBarrelHealth) Gear.State &= ~gstFrozen
  if (caseShouldDestroy(Gear)) {
    destroyCase(Gear)
    return
  }
  if (k === TGearType.gtExplosives ? !barrelSettle(Gear) : !caseSpawnTimer(Gear)) return
  if (!isZero(Gear.dY) || TestCollisionYwithGear(Gear, 1) === 0) caseFall(Gear)
  if (isZero(Gear.dY)) AddCI(Gear)
  else DeleteCI(Gear)
}

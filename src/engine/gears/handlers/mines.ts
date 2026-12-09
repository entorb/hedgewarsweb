// Port of uGearsHandlersMess.pas: doStepMine, doStepCase (mines, cases, barrels, targets).
import { FreeActionsList } from "../../ai/ai.ts"
import {
  AddCI,
  DeleteCI,
  TestCollisionXwithGear,
  TestCollisionYwithGear,
} from "../../collisions.ts"
import {
  cBarrelHealth,
  EXPLAutoSound,
  gfInfAttack,
  gmDestroy,
  gmHJump,
  gmLJump,
  gstAnimation,
  gstAttacking,
  gstCollision,
  gstDrowning,
  gstFrozen,
  gstMoving,
  gsttmpFlag,
  gstWait,
  lfBouncy,
} from "../../consts.ts"
import { PlaySound, visualRandom } from "../../events.ts"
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
  isZero,
  SignAs,
} from "../../fixed.ts"
import {
  _0,
  _0_2,
  _0_4,
  _0_5,
  _0_02,
  _0_03,
  _0_15,
  _0_001,
  _1,
  _10,
  _50,
  _70,
  cLittle,
} from "../../fixedConsts.ts"
import { landState } from "../../land/land.ts"
import { GetRandom, GetRandomf } from "../../random.ts"
import { TargetHit } from "../../stats.ts"
import { TGearType, TSound, TVisualGearType } from "../../types.ts"
import { vars } from "../../variables.ts"
import { AddVisualGear } from "../../visual/visualGears.ts"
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

// uGearsHandlersMess.pas:2627. Pascal's dangling else: the DeleteGear branch belongs to `if Timer > 0`
export function doStepTarget(Gear: TGear): void {
  if (Gear.Timer === 0 && Gear.Tag === 0) {
    PlaySound(TSound.sndWarp)
    // workaround: save spawn Y for doStepCase
    Gear.Angle = hwRound(Gear.Y)
  }
  if (Gear.Tag === 0 && Gear.Timer < 1000) {
    Gear.Timer++
  } else if (Gear.Tag === 1) {
    Gear.Tag = 2
  } else if (Gear.Tag === 2) {
    if (Gear.Timer > 0) {
      Gear.Timer--
    } else {
      DeleteGear(Gear)
      return
    }
  }
  doStepCase(Gear)
}

// uGearsHandlersMess.pas:2434 destroy condition
function caseShouldDestroy(Gear: TGear): boolean {
  return Gear.Kind === TGearType.gtExplosives ? Gear.Health <= 0 : Gear.Damage > 0
}

// uGearsHandlersMess.pas:2496 damaged barrels smoke (unsynced random)
function barrelSmoke(Gear: TGear): void {
  if (
    Math.trunc((Gear.Health * 100) / cBarrelHealth) < visualRandom(90) &&
    (vars.GameTicks & 0xff) === 0
  ) {
    const kind =
      Math.trunc(cBarrelHealth / Gear.Health) > 2
        ? TVisualGearType.vgtSmoke
        : TVisualGearType.vgtSmokeWhite
    AddVisualGear(hwRound(Gear.X) - 16 + visualRandom(32), hwRound(Gear.Y) - 2, kind)
  }
}

// uGearsHandlersMess.pas:2486 barrel part, false = stop processing this step
function barrelSettle(Gear: TGear): boolean {
  if (hwGt(hwAbs(Gear.dX), _0_15) || (hwGt(hwAbs(Gear.dY), _0_15) && hwGt(hwAbs(Gear.dX), _0_02))) {
    Gear.doStep = doStepRollingBarrel
    return false
  }
  Gear.dX = _0
  barrelSmoke(Gear)
  Gear.Health -= Gear.Damage
  Gear.Damage = 0
  return true
}

// uGearsHandlersMess.pas:2380 moving rolling barrel: impact damage
function rollingBarrelMove(Gear: TGear): void {
  DeleteCI(Gear)
  vars.AllInactive = false
  const dxdy = hwAdd(hwAbs(Gear.dX), hwAbs(Gear.dY))
  doStepFallingGear(Gear)
  if ((Gear.State & gstCollision) !== 0 && hwGt(dxdy, _0_4)) {
    if (TestCollisionYwithGear(Gear, 1) !== 0) {
      Gear.State |= gsttmpFlag
      // vgtDust particles (visual only, not ported yet: AddVisualGear returns null)
      for (let i = Math.min(12, hwRound(hwMul(dxdy, _10))); i >= 0; i--)
        AddVisualGear(
          hwRound(Gear.X) - 5 + visualRandom(10),
          hwRound(Gear.Y) + 12,
          TVisualGearType.vgtDust,
        )
    }
    Gear.Damage += hwRound(hwMul(dxdy, _50))
  }
  CalcRotationDirAngle(Gear)
}

// uGearsHandlersMess.pas:2367
export function doStepRollingBarrel(Gear: TGear): void {
  if (isZero(Gear.dX) && isZero(Gear.dY) && TestCollisionYwithGear(Gear, 1) === 0)
    Gear.dY = SignAs(cLittle, Gear.dY)
  Gear.State |= gstAnimation
  if (Gear.Health < cBarrelHealth) Gear.State &= ~gstFrozen
  if (isZero(Gear.dX) && isZero(Gear.dY)) {
    Gear.State |= gsttmpFlag
    AddCI(Gear)
  } else rollingBarrelMove(Gear)
  if (!Gear.dY.isNegative && hwLt(Gear.dY, _0_001) && TestCollisionYwithGear(Gear, 1) !== 0)
    Gear.dY = _0
  if (hwLt(hwAbs(Gear.dX), _0_001)) Gear.dX = _0
  if (Gear.Health > 0) barrelSmoke(Gear)
  Gear.Health -= Gear.Damage
  Gear.Damage = 0
  if (Gear.Health <= 0) doStepCase(Gear)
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

// uGearsHandlersMess.pas:2434 (crate spawn animation arrives with crates in Phase 5)
export function doStepCase(Gear: TGear): void {
  const k = Gear.Kind
  if ((Gear.Message & gmDestroy) !== 0) {
    DeleteGear(Gear)
    FreeActionsList()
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

// uGearsHandlersMess.pas:2287 sticky mine: stick to whatever it touches (unless it bounces)
function sMineStick(Gear: TGear): void {
  let land = TestCollisionXwithGear(Gear, 2)
  if (land === 0) land = TestCollisionYwithGear(Gear, -2)
  if (land === 0) land = TestCollisionXwithGear(Gear, -2)
  if (land === 0) land = TestCollisionYwithGear(Gear, 2)
  if (land !== 0 && ((land & lfBouncy) === 0 || (Gear.State & gstMoving) === 0)) {
    if ((Gear.State & gstMoving) !== 0 || !isZero(Gear.dX) || !isZero(Gear.dY)) {
      PlaySound(TSound.sndRopeAttach)
      Gear.dX = _0
      Gear.dY = _0
      Gear.State &= ~gstMoving
      AddCI(Gear)
    }
  } else {
    Gear.State |= gstMoving
    DeleteCI(Gear)
    doStepFallingGear(Gear)
    vars.AllInactive = false
    CalcRotationDirAngle(Gear)
  }
}

// uGearsHandlersMess.pas:2287 armed sticky mine, returns true when the gear was deleted
function sMineArmed(Gear: TGear): boolean {
  if ((Gear.State & gstAttacking) === 0 && (Gear.State & gstFrozen) === 0) {
    if ((vars.GameTicks & 0x1f) === 0 && CheckGearNear(Gear, TGearType.gtHedgehog, 46, 32) !== null)
      Gear.State |= gstAttacking
  } else if ((Gear.State & gstFrozen) === 0) {
    vars.AllInactive = false
    if (Gear.Timer === 0) {
      doMakeExplosion(hwRound(Gear.X), hwRound(Gear.Y), Gear.Boom, Gear.Hedgehog, EXPLAutoSound)
      DeleteGear(Gear)
      return true
    }
    if ((Gear.Timer & 0xff) === 0) PlaySound(TSound.sndMineTick)
    Gear.Timer--
  }
  return false
}

// uGearsHandlersMess.pas:2287
export function doStepSMine(Gear: TGear): void {
  sMineStick(Gear)
  Gear.RenderTimer = (Gear.State & (gstFrozen | gstAttacking | gstDrowning)) === 0
  if ((Gear.State & gsttmpFlag) !== 0 && Gear.Health !== 0) {
    sMineArmed(Gear)
  } else if (
    ((landState.GameFlags & gfInfAttack) === 0 &&
      (vars.TurnTimeLeft === 0 || Gear.Hedgehog?.Gear == null)) ||
    ((landState.GameFlags & gfInfAttack) !== 0 && vars.GameTicks > Gear.FlightTime)
  ) {
    Gear.State |= gsttmpFlag
  }
}

// Port of uGearsHedgehog.pas: hog stepping, jumping, falling, aiming, ammo selection, attack, death.
import { ApplyAmmoChanges, GetCurAmmoEntry, OnUsedAmmo } from "../ammos.ts"
import {
  AddCI,
  CheckCoordInWater,
  DeleteCI,
  TestCollisionX,
  TestCollisionXKick,
  TestCollisionXwithGear,
  TestCollisionXwithXYShift,
  TestCollisionYKick,
  TestCollisionYwithGear,
  TestCollisionYwithXYShift,
} from "../collisions.ts"
import { ParseCommand } from "../commands.ts"
import {
  ammoprop_AltAttack,
  ammoprop_AltUse,
  ammoprop_AttackInMove,
  ammoprop_Effect,
  ammoprop_ForceTurnEnd,
  ammoprop_NeedTarget,
  ammoprop_NoRoundEnd,
  ammoprop_Power,
  ammoprop_SetBounce,
  ammoprop_Timerable,
  ammoprop_Utility,
  bouncinessLevels,
  cCurrHHZ,
  cHHStepTicks,
  cMaxPower,
  cMaxSlotAmmoIndex,
  cMaxSlotIndex,
  EXPLAutoSound,
  gfInfAttack,
  gfKing,
  gfLowGravity,
  gfMoreWind,
  gfMultiWeapon,
  gmAnimate,
  gmAttack,
  gmDestroy,
  gmDown,
  gmHJump,
  gmLeft,
  gmLJump,
  gmPrecise,
  gmRight,
  gmSlot,
  gmTimer,
  gmUp,
  gmWeapon,
  gstAnimation,
  gstAttacked,
  gstAttacking,
  gstChooseTarget,
  gstCollision,
  gstDrowning,
  gstHHDeath,
  gstHHDriven,
  gstHHGone,
  gstHHHJump,
  gstHHJumping,
  gstLoser,
  gstMoving,
  gstNoDamage,
  gstNotKickable,
  gstSubmersible,
  gstWait,
  gstWinner,
  lfBouncy,
  lfIce,
  MSGPARAM_INVALID,
  NoPointX,
} from "../consts.ts"
import { emit, PlaySound, visualRandom } from "../events.ts"
import {
  hw,
  hwAbs,
  hwAdd,
  hwDiv,
  type hwFloat,
  hwGt,
  hwLt,
  hwMul,
  hwNeg,
  hwRound,
  hwSign,
  hwSqr,
  hwSub,
  int2hwFloat,
  isZero,
  SignAs,
} from "../fixed.ts"
import {
  _0,
  _0_2,
  _0_8,
  _0_9,
  _0_01,
  _0_02,
  _0_03,
  _0_15,
  _0_25,
  _0_39,
  _0_55,
  _0_84,
  _0_87,
  _0_93,
  _0_96,
  _0_003,
  _0_999,
  _1,
  _2,
  cLittle,
} from "../fixedConsts.ts"
import { landState } from "../land/land.ts"
import { AmmoUsed, getIsTurnSkipped } from "../stats.ts"
import { TeamGoneEffect } from "../teams.ts"
import { TAmmoType, TGearType, THogEffect, TSound, TWorldEdge } from "../types.ts"
import { vars } from "../variables.ts"
import type { TGear, THedgehog } from "./gear.ts"
import { doStepFallingGear } from "./handlers/falling.ts"
import { AddGear, DeleteGear, InsertGearToList, RemoveGearFromList } from "./list.ts"
import {
  CalcRotationDirAngle,
  CheckGearDrowning,
  CheckGearNear,
  CheckHHDamage,
  CheckIce,
  doMakeExplosion,
  MakeHedgehogsStep,
  ResurrectHedgehog,
  SetAllHHToActive,
  SetAllToActive,
  WorldWrap,
} from "./utils.ts"

let GHStepTicks = 0 // uGearsHedgehog.pas:45

// test hook: Pascal keeps GHStepTicks across games too
export function resetHedgehogState(): void {
  GHStepTicks = 0
}

const gf = (flag: number): boolean => (landState.GameFlags & flag) !== 0
const ammoz = (a: TAmmoType) => vars.Ammoz[a] as (typeof vars.Ammoz)[number]
const propz = (a: TAmmoType): number => ammoz(a).Ammo.Propz
const hhOf = (g: TGear): THedgehog => g.Hedgehog as THedgehog
const SetLittle = (r: hwFloat): hwFloat => SignAs(cLittle, r) // uUtils.pas:429
// hog deleted (Pascal var param set to nil by FindPlace in ResurrectHedgehog)
const gone = (g: TGear): boolean => g.Hedgehog?.Gear !== g

// uVariables.pas:860 Wavez (taunt animations)
const Wavez = [
  { FramesCount: 12, Interval: 125, Voice: TSound.sndNone, VoiceDelay: 0 },
  { FramesCount: 14, Interval: 125, Voice: TSound.sndNone, VoiceDelay: 0 },
  { FramesCount: 16, Interval: 125, Voice: TSound.sndHello, VoiceDelay: 5 },
  { FramesCount: 14, Interval: 125, Voice: TSound.sndNone, VoiceDelay: 0 },
  { FramesCount: 24, Interval: 125, Voice: TSound.sndNone, VoiceDelay: 0 },
  { FramesCount: 24, Interval: 125, Voice: TSound.sndNone, VoiceDelay: 0 },
  { FramesCount: 49, Interval: 38, Voice: TSound.sndNone, VoiceDelay: 0 },
]

// uGearsHedgehog.pas:60 weapon switch allowed?
function canChangeAmmo(HHGear: TGear): boolean {
  return !(
    ((HHGear.State & (gstAttacking | gstAttacked)) !== 0 && !gf(gfInfAttack)) ||
    (HHGear.State & gstHHDriven) === 0
  )
}

// uGearsHedgehog.pas:60 weapon switch during multishoot ends the multishoot
function endMultiShoot(hh: THedgehog): void {
  if (hh.Effects[THogEffect.heArtillery] === 2) hh.Effects[THogEffect.heArtillery] = 0
  if ((propz(hh.CurAmmoType) & ammoprop_NoRoundEnd) === 0) {
    hh.MultiShootAttacks = ammoz(hh.CurAmmoType).Ammo.NumPerTurn
    AfterAttack()
  } else {
    OnUsedAmmo(hh)
  }
}

// uGearsHedgehog.pas:60 cycle to the next usable ammo in the same slot (wraps once)
function nextInSlot(
  hh: THedgehog,
  slot: number,
  start: number,
  usable: (s: number, i: number) => boolean,
): number {
  let ammoidx = start
  let i = 0
  do {
    ammoidx++
    if (ammoidx > cMaxSlotAmmoIndex) {
      i++
      hh.CurAmmoType = TAmmoType.amNothing
      ammoidx = -1
    }
  } while (!(i === 1 || usable(slot, ammoidx)))
  return ammoidx
}

// uGearsHedgehog.pas:60 (Ammo store: [slot][index])
export function ChangeAmmo(HHGear: TGear): boolean {
  let slot = HHGear.MsgParam
  const hh = hhOf(HHGear)
  const Ammo = hh.Ammo as NonNullable<THedgehog["Ammo"]>
  const at = (s: number, i: number) =>
    (Ammo[s] as NonNullable<THedgehog["Ammo"]>[number])[i] as { AmmoType: TAmmoType; Count: number }
  HHGear.Message &= ~gmSlot
  const prevAmmo = hh.CurAmmoType
  let ammoidx = 0
  if (!canChangeAmmo(HHGear)) return false
  while (ammoidx < cMaxSlotAmmoIndex && at(slot, ammoidx).AmmoType !== hh.CurAmmoType) ammoidx++
  if (hh.MultiShootAttacks > 0) endMultiShoot(hh)
  hh.MultiShootAttacks = 0
  HHGear.Message &= ~(gmLJump | gmHJump)
  const turn = hh.Team.Clan?.TurnNumber ?? 0
  const usable = (s: number, i: number) =>
    at(s, i).Count > 0 && turn > ammoz(at(s, i).AmmoType).SkipTurns
  if (ammoz(hh.CurAmmoType).Slot === slot) {
    ammoidx = nextInSlot(hh, slot, ammoidx, usable)
  } else {
    let i = 0
    while (i <= cMaxSlotAmmoIndex && !usable(slot, i)) i++
    ammoidx = i <= cMaxSlotAmmoIndex ? i : -1
  }
  if (ammoidx >= 0) hh.CurAmmoType = at(slot, ammoidx).AmmoType
  if (hh.CurAmmoType === prevAmmo && slot < cMaxSlotIndex) {
    slot++
    HHGear.MsgParam = slot
    ChangeAmmo(HHGear)
  }
  return true
}

// uGearsHedgehog.pas:136
export function HHSetWeapon(HHGear: TGear): void {
  let s = false
  const weap = HHGear.MsgParam as TAmmoType
  const hh = hhOf(HHGear)
  HHGear.Message &= ~gmWeapon
  if ((hh.Team.Clan?.TurnNumber ?? 0) <= ammoz(weap).SkipTurns) return
  HHGear.MsgParam = ammoz(weap).Slot
  let t = cMaxSlotAmmoIndex
  const prevState = HHGear.State
  let newState = prevState
  while (hh.CurAmmoType !== weap && t >= 0) {
    s = ChangeAmmo(HHGear)
    if (HHGear.State !== prevState) newState = HHGear.State
    HHGear.State = prevState
    t--
  }
  HHGear.State = newState
  if (s) ApplyAmmoChanges(hh)
}

// uGearsHedgehog.pas:174
export function HHSetTimer(Gear: TGear): void {
  Gear.Message &= ~gmTimer
  const hh = hhOf(Gear)
  const CurWeapon = GetCurAmmoEntry(hh)
  if (((Gear.State & gstAttacked) !== 0 && !gf(gfInfAttack)) || (Gear.State & gstHHDriven) === 0)
    return
  if ((Gear.Message & gmPrecise) !== 0 && (CurWeapon.Propz & ammoprop_SetBounce) !== 0) {
    if (Gear.MsgParam >= 1 && Gear.MsgParam <= 5)
      emit({ type: "caption", text: `Bounciness ${Gear.MsgParam}` })
    CurWeapon.Bounciness = bouncinessLevels[Gear.MsgParam - 1] as number
  } else if ((CurWeapon.Propz & ammoprop_Timerable) !== 0) {
    CurWeapon.Timer = 1000 * Gear.MsgParam
    const team = vars.CurrentTeam
    if (team) ApplyAmmoChanges(team.Hedgehogs[team.CurrHedgehog] as THedgehog)
  }
}

// uGearsHedgehog.pas:283 may the hog attack right now?
function canAttack(Gear: TGear, hh: THedgehog): boolean {
  const cag = vars.CurAmmoGear
  return (
    (Gear.State & gstHHDriven) !== 0 &&
    (Gear.State & (gstAttacked | gstChooseTarget)) === 0 &&
    ((Gear.State & gstMoving) === 0 ||
      Gear.Power > 0 ||
      hh.CurAmmoType === TAmmoType.amTeleport ||
      (cag !== null && (propz(cag.AmmoType) & ammoprop_AltAttack) !== 0) ||
      (propz(hh.CurAmmoType) & ammoprop_AttackInMove) !== 0) &&
    (vars.TargetPoint.X !== NoPointX || (propz(hh.CurAmmoType) & ammoprop_NeedTarget) === 0)
  )
}

// uGearsHedgehog.pas:267 (generic flow; weapon gear creation arrives per weapon in Phase 5)
export function Attack(Gear: TGear): void {
  const hh = hhOf(Gear)
  vars.bShowFinger = false
  if (!canAttack(Gear, hh)) {
    Gear.Message &= ~gmAttack
    return
  }
  Gear.State |= gstAttacking
  attackCharge(Gear, hh)
  if ((Gear.Message & gmAttack) !== 0) return
  if ((propz(hh.CurAmmoType) & ammoprop_Power) !== 0) PlaySound(TSound.sndThrowRelease)
  const voice = ammoz(hh.CurAmmoType).Ammo.AttackVoice
  if (voice !== TSound.sndNone) PlaySound(voice, vars.CurrentTeam?.voicepack)
  // shortcut: only amSkip/amNothing act here; weapon cases (AddGear per ammo, CurAmmoGear, FollowGear, bounciness) land in Phase 5
  if (hh.CurAmmoType === TAmmoType.amSkip) ParseCommand("/skip")
  AmmoUsed(hh.CurAmmoType)
  Gear.Power = 0
  if (vars.CurAmmoGear !== null && (propz(hh.CurAmmoType) & ammoprop_AltUse) === 0) {
    if (hh.CurAmmoType === TAmmoType.amRope || hh.CurAmmoType === TAmmoType.amResurrector) {
      Gear.Message |= gmAttack
    }
    vars.CurAmmoGear.Message = Gear.Message
  } else {
    AfterAttack()
  }
  vars.TargetPoint.X = NoPointX
}

// uGearsHedgehog.pas:267 power bar charge while the attack key is held
function attackCharge(Gear: TGear, hh: THedgehog): void {
  if (Gear.Power === cMaxPower || (propz(hh.CurAmmoType) & ammoprop_Power) === 0) {
    Gear.Message &= ~gmAttack
  } else {
    if (Gear.Power === 0) {
      vars.AttackBar = vars.CurrentTeam?.AttackBar ?? 0
      PlaySound(TSound.sndThrowPowerUp)
    }
    Gear.Power++
  }
}

// uGearsHedgehog.pas:601
export function AfterAttack(): void {
  const hh = vars.CurrentHedgehog as THedgehog
  const HHGear = hh.Gear
  const a = hh.CurAmmoType
  if (HHGear !== null) HHGear.State &= ~gstAttacking
  if ((propz(a) & ammoprop_Effect) === 0) {
    afterAttackShot(hh, HHGear, a)
  } else {
    OnUsedAmmo(hh)
    ApplyAmmoChanges(hh)
  }
  vars.AttackBar = 0
}

// uGearsHedgehog.pas:601 non-effect weapon: count the shot, end the round after the last one
function afterAttackShot(hh: THedgehog, HHGear: TGear | null, a: TAmmoType): void {
  hh.MultiShootAttacks++
  const per = ammoz(a).Ammo.NumPerTurn
  if (per > 0 && !gf(gfMultiWeapon)) {
    emit({ type: "caption", text: `${per - hh.MultiShootAttacks + 1} remaining` })
  }
  if (per >= hh.MultiShootAttacks || gf(gfMultiWeapon)) {
    vars.isInMultiShoot = true
    return
  }
  OnUsedAmmo(hh)
  afterAttackTurnTime(HHGear, a)
  if ((propz(a) & ammoprop_NoRoundEnd) === 0 && HHGear !== null) HHGear.State |= gstAttacked
  if (
    a === TAmmoType.amNothing ||
    (propz(a) & ammoprop_NoRoundEnd) !== 0 ||
    (gf(gfInfAttack) && (propz(a) & ammoprop_ForceTurnEnd) === 0)
  ) {
    ApplyAmmoChanges(hh)
  }
}

// uGearsHedgehog.pas:628 retreat time after the last shot
function afterAttackTurnTime(HHGear: TGear | null, a: TAmmoType): void {
  if ((propz(a) & ammoprop_NoRoundEnd) !== 0 || (gf(gfInfAttack) && !vars.PlacingHogs)) return
  if (vars.TagTurnTimeLeft === 0) vars.TagTurnTimeLeft = vars.TurnTimeLeft
  if (HHGear !== null && (HHGear.State & gstHHDriven) !== 0) {
    const cag = vars.CurAmmoGear
    const sub =
      cag !== null &&
      (cag.State & gstSubmersible) !== 0 &&
      CheckCoordInWater(hwRound(cag.X), hwRound(cag.Y))
    vars.TurnTimeLeft = Math.trunc((ammoz(a).TimeAfterTurn * vars.cGetAwayTime) / (sub ? 25 : 100))
    vars.IsGetAwayTime = true
  }
}

// uGearsHedgehog.pas:658
export function doStepHedgehogDead(Gear: TGear): void {
  const frametime = 200
  const hh = hhOf(Gear)
  if (hh.Unplaced) return
  if (Gear.Timer > 1) {
    vars.AllInactive = false
    Gear.Timer--
    if (Gear.Timer % frametime === 0) Gear.Pos++
  } else if (Gear.Timer === 1) {
    hh.Effects[THogEffect.heFrozen] = 0
    Gear.State |= gstNoDamage
    doMakeExplosion(
      hwRound(Gear.X),
      hwRound(Gear.Y),
      Gear.Boom,
      vars.CurrentHedgehog,
      EXPLAutoSound,
    )
    const grave = AddGear(hwRound(Gear.X), hwRound(Gear.Y), TGearType.gtGrave, 0, _0, _0, 0)
    grave.Hedgehog = hh
    grave.Pos = Gear.uid
    DeleteGear(Gear)
    SetAllToActive()
  } else {
    vars.AllInactive = false
    Gear.Z = cCurrHHZ
    RemoveGearFromList(Gear)
    InsertGearToList(Gear)
    PlaySound(
      [TSound.sndByeBye, TSound.sndSoLong, TSound.sndOhDear][visualRandom(3)] as TSound,
      hh.Team.voicepack,
    )
    Gear.Pos = 0
    Gear.Timer = frametime * 6
  }
}

// uGearsHedgehog.pas:701
export function doStepHedgehogGone(Gear: TGear): void {
  const frametime = 65
  const hh = hhOf(Gear)
  if (hh.Unplaced) return
  if (Gear.Timer > 1) {
    vars.AllInactive = false
    Gear.Timer--
    if (Gear.Timer % frametime === 0) Gear.Pos++
  } else if (Gear.Timer === 1) {
    DeleteGear(Gear)
    SetAllToActive()
  } else {
    vars.AllInactive = false
    Gear.Z = cCurrHHZ
    RemoveGearFromList(Gear)
    InsertGearToList(Gear)
    const first = hh.Team.Hedgehogs.find((h) => h.Gear !== null)
    if (first?.Gear === Gear) {
      PlaySound(TSound.sndByeBye, hh.Team.voicepack)
      PlaySound(TSound.sndWarp)
    }
    Gear.Pos = 0
    Gear.Timer = frametime * 11
  }
}

// uGearsHedgehog.pas:845
export function HedgehogStep(Gear: TGear): void {
  const hh = hhOf(Gear)
  if ((Gear.State & (gstAttacking | gstMoving)) !== 0) return
  if (vars.isCursorVisible) {
    const CurWeapon = GetCurAmmoEntry(hh)
    const pc = ammoz(CurWeapon.AmmoType).PosCount
    if (pc < 2) return
    if ((Gear.Message & gmLeft) !== 0) CurWeapon.Pos = (CurWeapon.Pos - 1 + pc) % pc
    else if ((Gear.Message & gmRight) === 0) {
      return
    } else {
      CurWeapon.Pos = (CurWeapon.Pos + 1) % pc
    }
    GHStepTicks = 200
    return
  }
  if (hh.Unplaced) return
  if ((Gear.Message & gmAnimate) !== 0) {
    Gear.Message = 0
    Gear.State |= gstAnimation
    Gear.Tag = Gear.MsgParam
    Gear.Timer = 0
    Gear.Pos = 0
  }
  if ((Gear.Message & gmLJump) !== 0) {
    longJump(Gear, hh)
    return
  }
  if ((Gear.Message & gmHJump) !== 0) {
    DeleteCI(Gear)
    Gear.Message &= ~gmHJump
    Gear.dY = hwNeg(_0_2)
    Gear.dX = SetLittle(Gear.dX)
    Gear.State |= gstMoving | gstHHJumping
    PlaySound(TSound.sndJump3, hh.Team.voicepack)
    return
  }
  walk(Gear, hh)
}

// uGearsHedgehog.pas:880 (Pascal: the exit inside the jump block ends the step either way)
function longJump(Gear: TGear, hh: THedgehog): void {
  Gear.Message &= ~gmLJump
  DeleteCI(Gear)
  if (TestCollisionYwithGear(Gear, -1) === 0) {
    if (TestCollisionXwithXYShift(Gear, _0, -2, hwSign(Gear.dX)) === 0) Gear.Y = hwSub(Gear.Y, _2)
    else if (TestCollisionXwithXYShift(Gear, _0, -1, hwSign(Gear.dX)) === 0)
      Gear.Y = hwSub(Gear.Y, _1)
  }
  if (
    TestCollisionXwithGear(Gear, hwSign(Gear.dX)) === 0 &&
    TestCollisionYwithGear(Gear, -1) === 0
  ) {
    Gear.dY = hwNeg(_0_15)
    if (hh.Effects[THogEffect.heArtillery] === 0) Gear.dX = SignAs(_0_15, Gear.dX)
    Gear.State |= gstMoving | gstHHJumping
    PlaySound(TSound.sndJump1, hh.Team.voicepack)
  }
}

// uGearsHedgehog.pas:914
function walk(Gear: TGear, hh: THedgehog): void {
  if (
    (Gear.Message & (gmLeft | gmRight)) !== 0 &&
    (Gear.State & gstMoving) === 0 &&
    CheckGearNear(Gear, TGearType.gtPortal, 26, 26) === null
  ) {
    Gear.PortalCounter = 0
  }
  const PrevdX = hwSign(Gear.dX)
  if ((Gear.Message & gmLeft) !== 0) Gear.dX = hw(true, 0, 0)
  else if ((Gear.Message & gmRight) === 0) {
    return
  } else {
    Gear.dX = _0
  }
  vars.StepSoundTimer = cHHStepTicks
  GHStepTicks = cHHStepTicks
  if (PrevdX !== hwSign(Gear.dX)) {
    vars.FollowGear = Gear
    return
  }
  DeleteCI(Gear)
  hh.visStepPos = (hh.visStepPos + 1) & 7
  const cag = vars.CurAmmoGear
  if (
    (hh.Effects[THogEffect.heArtillery] === 0 || cag?.Kind === TGearType.gtBlowTorch) &&
    (Gear.Message & gmPrecise) === 0
  )
    MakeHedgehogsStep(Gear)
  SetAllHHToActive(false)
  AddCI(Gear)
}

// uGearsHedgehog.pas:946
export function HedgehogChAngle(HHGear: TGear): void {
  const hh = hhOf(HHGear)
  const cag = vars.CurAmmoGear
  const rope = hh.CurAmmoType === TAmmoType.amRope || cag?.AmmoType === TAmmoType.amRope
  const da =
    (rope && (HHGear.State & (gstMoving | gstHHJumping)) === gstMoving) ||
    (hh.CurAmmoType === TAmmoType.amPortalGun && (HHGear.State & gstMoving) !== 0)
      ? 2
      : 1
  if (
    (HHGear.Message & gmPrecise) === 0 ||
    cag?.AmmoType === TAmmoType.amJetpack ||
    vars.GameTicks % 5 === 1
  ) {
    if ((HHGear.Message & gmUp) !== 0 && HHGear.Angle >= vars.CurMinAngle + da) HHGear.Angle -= da
    else if ((HHGear.Message & gmDown) !== 0 && HHGear.Angle + da <= vars.CurMaxAngle)
      HHGear.Angle += da
  }
}

// uGearsHedgehog.pas:966
function moveHedgehogOutOfWall(Gear: TGear): void {
  let colly = TestCollisionYwithGear(Gear, 1) !== 0
  while (colly) {
    const hx = Gear.X
    Gear.X = hwAdd(hx, _1)
    const collxl = TestCollisionX(Gear, -1) !== 0
    Gear.X = hwSub(hx, _1)
    const collxr = TestCollisionX(Gear, 1) !== 0
    Gear.X = hx
    if (collxl === collxr) break
    if (collxl) {
      if (TestCollisionX(Gear, 1) !== 0) break
      Gear.X = hwAdd(Gear.X, _1)
    } else {
      if (TestCollisionX(Gear, -1) !== 0) break
      Gear.X = hwSub(Gear.X, _1)
    }
    colly = TestCollisionYwithGear(Gear, 1) !== 0
  }
}

const clampQ = (f: hwFloat): hwFloat =>
  f.Round > 1 || (f.Round === 1 && f.Frac > 3_865_470_566) ? hw(f.isNegative, 1, 3_865_470_566) : f // 8160437862

// uGearsHedgehog.pas:1048 airborne branch of doStepHedgehogMoving
function hogFalling(Gear: TGear, isUnderwater: boolean): void {
  const land = TestCollisionYKick(Gear, -1)
  if (Gear.dY.isNegative && land !== 0) {
    if ((land & lfBouncy) !== 0) {
      doStepFallingGear(Gear)
      Gear.AdvBounce = 1
      Gear.dX = hwMul(Gear.dX, _0_8)
    }
    if ((land & lfBouncy) === 0 || (Gear.State & gstCollision) !== 0) Gear.dY = _0
    Gear.State &= ~gstCollision
  }
  Gear.State |= gstMoving
  if (
    (Gear.State & gstHHDriven) !== 0 &&
    vars.FollowGear !== null &&
    !vars.CurrentTeam?.ExtDriven &&
    hwGt(hwAdd(hwSqr(Gear.dX), hwSqr(Gear.dY)), _0_003)
  ) {
    vars.FollowGear = Gear
  }
  if (isUnderwater) {
    Gear.dY = hwAdd(Gear.dY, hwDiv(vars.cGravity, _2))
    return
  }
  Gear.dY = hwAdd(Gear.dY, vars.cGravity)
  const cag = vars.CurAmmoGear
  if (
    gf(gfMoreWind) &&
    (Gear.Damage !== 0 ||
      cag?.AmmoType === TAmmoType.amJetpack ||
      cag?.AmmoType === TAmmoType.amBirdy ||
      hwGt(hwAdd(hwAbs(Gear.dY), hwAbs(Gear.dX)), _0_55))
  ) {
    Gear.dX = hwAdd(Gear.dX, hwDiv(vars.cWindSpeed, Gear.Density))
  }
}

// uGearsHedgehog.pas:1086 grounded branch of doStepHedgehogMoving
function hogGrounded(Gear: TGear): void {
  const land = TestCollisionYwithGear(Gear, 1)
  if (
    hwLt(hwAdd(hwAbs(Gear.dX), hwAbs(Gear.dY)), _0_55) &&
    (land & lfIce) === 0 &&
    ((land & lfBouncy) === 0 || (Gear.State & gstCollision) !== 0) &&
    Gear.Damage === 0 &&
    (Gear.State & gstHHJumping) !== 0
  ) {
    Gear.dX = SetLittle(Gear.dX)
  }
  if (Gear.dY.isNegative) Gear.dY = hwAdd(Gear.dY, vars.cGravity)
  else landOnGround(Gear, land)
  if ((Gear.State & gstMoving) !== 0) {
    if ((land & lfIce) === 0) {
      Gear.dX = hwMul(Gear.dX, Gear.Friction)
    } else {
      Gear.dX = hwMul(Gear.dX, hwSub(_1, hwDiv(hwSub(_1, Gear.Friction), _2)))
    }
  }
}

function landOnGround(Gear: TGear, land: number): void {
  if ((land & lfBouncy) !== 0) {
    doStepFallingGear(Gear)
    Gear.AdvBounce = 1
    Gear.dX = hwMul(Gear.dX, _0_8)
  }
  CheckHHDamage(Gear)
  if ((land & lfBouncy) === 0 || (Gear.State & gstCollision) !== 0) {
    if (
      (Gear.State & gstHHHJump) !== 0 &&
      hhOf(Gear).Effects[THogEffect.heArtillery] === 0 &&
      hwLt(hwAbs(Gear.dX), _0_02)
    ) {
      if ((land & lfBouncy) !== 0) Gear.dY = _0
      Gear.dX = hw(!Gear.dX.isNegative, Gear.dX.Round, Gear.dX.Frac)
    }
    Gear.State &= ~(gstHHJumping | gstHHHJump)
    if ((land & lfBouncy) === 0 || hwLt(hwAbs(Gear.dX), _0_02)) Gear.dY = _0
  }
  Gear.State &= ~gstCollision
}

// settle: stop and drop up to 6 px; returns false if the hog was deleted
function settle(Gear: TGear): boolean {
  let cnt = 0
  while (
    cnt < 6 &&
    !CheckGearDrowning(Gear) &&
    !gone(Gear) &&
    TestCollisionYwithGear(Gear, 1) === 0
  ) {
    Gear.Y = hwAdd(Gear.Y, _1)
    cnt++
  }
  return !gone(Gear)
}

const climbDamp = [_0_96, _0_93, _0_9, _0_87, _0_84]

// uGearsHedgehog.pas:1147 sliding into a wall: climb up to 5 px or bounce/stop
function wallKick(Gear: TGear, isFalling: boolean): void {
  if (isFalling) {
    if (hwGt(hwAbs(Gear.dX), cLittle) && (Gear.State & gstHHJumping) === 0)
      Gear.dX = hwMul(hwNeg(Gear.Elasticity), Gear.dX)
    else Gear.dX = SetLittle(Gear.dX)
    return
  }
  if (!hwGt(hwAbs(Gear.dX), _0_01)) {
    Gear.State &= ~gstMoving
    if (settle(Gear)) Gear.dX = SetLittle(Gear.dX)
    return
  }
  if (wallClimb(Gear)) return
  if (hwGt(hwAbs(Gear.dX), _0_02)) {
    Gear.dX = hwMul(hwNeg(Gear.Elasticity), Gear.dX)
  } else {
    Gear.State &= ~gstMoving
    if (settle(Gear)) Gear.dX = SetLittle(Gear.dX)
  }
}

// uGearsHedgehog.pas:1147 try to climb up to 5 px, true if climbed
function wallClimb(Gear: TGear): boolean {
  const dir = hwSign(Gear.dX)
  const shiftX = hwSub(int2hwFloat(dir), Gear.dX)
  for (let up = 1; up <= 5; up++) {
    if (
      TestCollisionXwithXYShift(Gear, shiftX, -up, dir) === 0 &&
      TestCollisionYwithXYShift(Gear, dir - hwRound(Gear.dX), -1, -1) === 0
    ) {
      Gear.X = hwAdd(Gear.X, Gear.dX)
      Gear.dX = hwMul(Gear.dX, climbDamp[up - 1] as hwFloat)
      Gear.Y = hwSub(Gear.Y, int2hwFloat(up))
      return true
    }
  }
  return false
}

// uGearsHedgehog.pas:1240 apply velocity and land
function moveAndLand(Gear: TGear): void {
  Gear.State &= ~gstAnimation
  Gear.X = hwAdd(Gear.X, Gear.dX)
  Gear.Y = hwAdd(Gear.Y, Gear.dY)
  if (!Gear.dY.isNegative && TestCollisionYKick(Gear, 1) === 0) {
    const land = TestCollisionYwithXYShift(Gear, 0, 1, 1)
    if ((land & lfBouncy) !== 0) doStepFallingGear(Gear)
    Gear.AdvBounce = 1 // unconditional in Pascal (misleading indentation)
    if (land !== 0 && ((land & lfBouncy) === 0 || (Gear.State & gstCollision) !== 0)) {
      CheckHHDamage(Gear)
      Gear.dY = _0
      Gear.Y = hwAdd(Gear.Y, _1)
    }
    Gear.State &= ~gstCollision
  }
  if ((Gear.State & gstDrowning) !== 0 && vars.CurrentHedgehog?.Gear === Gear)
    vars.isCursorVisible = false
}

// uGearsHedgehog.pas:1268 homerun / flight bookkeeping
function flightChecks(Gear: TGear, isUnderwater: boolean): void {
  const s = landState
  if (!isZero(Gear.dY) && Gear.FlightTime > 0 && !gf(gfLowGravity)) {
    Gear.FlightTime++
    if (
      Gear.FlightTime > 1500 &&
      (hwRound(Gear.X) < s.leftX - 250 || hwRound(Gear.X) > s.rightX + 250)
    ) {
      Gear.FlightTime = 0
      emit({ type: "caption", text: "Home run!" })
      PlaySound(TSound.sndHomerun)
    }
  } else Gear.FlightTime = 0
  const hh = hhOf(Gear)
  const x = hwRound(Gear.X)
  if (
    s.WorldEdge === TWorldEdge.weNone &&
    !hh.FlownOffMap &&
    !isZero(Gear.dX) &&
    !isUnderwater &&
    (Gear.State & gstHHDriven) === 0 &&
    hwRound(Gear.Y) < s.cWaterLine - 300 &&
    (x < s.leftX - 2048 || x > s.rightX + 2048)
  ) {
    PlaySound(TSound.sndFlyAway, hh.Team.voicepack)
    hh.FlownOffMap = true
  }
}

// uGearsHedgehog.pas:1015 slow enough on the ground: stop, false = stop processing
function hogComeToRest(Gear: TGear): boolean {
  if (!vars.GameOver) Gear.State &= ~gstWinner
  Gear.State &= ~gstMoving
  if (!settle(Gear)) return false
  Gear.dX = SetLittle(Gear.dX)
  Gear.dY = _0
  return true
}

// uGearsHedgehog.pas:1015 clamp speed, fall or ground step, water drag; returns isFalling
function hogMoveStep(Gear: TGear, isUnderwater: boolean): boolean {
  Gear.dX = clampQ(Gear.dX)
  Gear.dY = clampQ(Gear.dY)
  let isFalling = Gear.dY.isNegative
  if (!isFalling) {
    moveHedgehogOutOfWall(Gear)
    isFalling = TestCollisionYKick(Gear, 1) === 0
  }
  if (isFalling) {
    hogFalling(Gear, isUnderwater)
  } else {
    hogGrounded(Gear)
  }
  if ((Gear.State & (gstMoving | gstHHJumping | gstHHHJump)) !== 0) DeleteCI(Gear)
  if (isUnderwater) {
    Gear.dY = hwMul(Gear.dY, _0_999)
    Gear.dX = hwMul(Gear.dX, _0_999)
  }
  return isFalling
}

// uGearsHedgehog.pas:1015
export function doStepHedgehogMoving(Gear: TGear): void {
  if (hhOf(Gear).Unplaced) {
    Gear.dY = _0
    Gear.dX = _0
    Gear.State &= ~gstMoving
    return
  }
  const isUnderwater = CheckCoordInWater(hwRound(Gear.X), hwRound(Gear.Y) + Gear.Radius)
  const isFalling = hogMoveStep(Gear, isUnderwater)
  if ((Gear.State & gstMoving) !== 0 && TestCollisionXKick(Gear, hwSign(Gear.dX)) !== 0) {
    wallKick(Gear, isFalling)
  }
  if (gone(Gear)) return
  if (!isFalling && hwLt(hwAdd(hwAbs(Gear.dX), hwAbs(Gear.dY)), _0_03)) {
    if (!hogComeToRest(Gear)) return
  } else {
    Gear.State |= gstMoving
  }
  if ((Gear.State & gstMoving) !== 0) {
    moveAndLand(Gear)
    if (gone(Gear)) return
  }
  flightChecks(Gear, isUnderwater)
}

// uGearsHedgehog.pas:1308 end of turn for the driven hog
function endDrivenTurn(HHGear: TGear, hh: THedgehog): void {
  if (vars.TagTurnTimeLeft === 0) vars.TagTurnTimeLeft = vars.TurnTimeLeft
  vars.TurnTimeLeft = 0
  if (
    !(vars.GameOver || gf(gfInfAttack)) &&
    (HHGear.State & gstAttacked) === 0 &&
    HHGear.Damage === 0 &&
    HHGear.Health > 0 &&
    !getIsTurnSkipped()
  ) {
    PlaySound(TSound.sndBoring, hh.Team.voicepack)
    emit({ type: "caption", text: `${hh.Name} ran out of time` })
  }
  vars.isCursorVisible = false
  HHGear.State &= ~(gstHHDriven | gstAnimation | gstAttacking)
  vars.AttackBar = 0
  if (HHGear.Damage > 0 || HHGear.Health === 0) HHGear.State &= ~(gstHHJumping | gstHHHJump)
}

function stepAnimation(HHGear: TGear, hh: THedgehog): void {
  HHGear.Message = 0
  const w = Wavez[HHGear.Tag] ?? Wavez[0]
  if (!w) return
  if (HHGear.Pos === w.VoiceDelay && HHGear.Timer === 0) PlaySound(w.Voice, hh.Team.voicepack)
  HHGear.Timer++
  if (HHGear.Timer === w.Interval) {
    HHGear.Timer = 0
    HHGear.Pos++
    if (HHGear.Pos === w.FramesCount) HHGear.State &= ~gstAnimation
  }
}

// uGearsHedgehog.pas:1366 jumping/falling while driven
function drivenMoving(HHGear: TGear, hh: THedgehog): void {
  const wasJumping = (HHGear.State & gstHHJumping) !== 0
  if (
    (HHGear.Message & gmHJump) !== 0 &&
    wasJumping &&
    (HHGear.State & gstHHHJump) === 0 &&
    !hwGt(hwAbs(HHGear.dX), cLittle) &&
    hwLt(HHGear.dY, hwNeg(_0_02))
  ) {
    HHGear.State |= gstHHHJump
    HHGear.dY = hwNeg(_0_25)
    if (hh.Effects[THogEffect.heArtillery] === 0) HHGear.dX = hwNeg(SignAs(_0_02, HHGear.dX))
    PlaySound(TSound.sndJump2, hh.Team.voicepack)
  }
  HHGear.Message &= ~(gmLJump | gmHJump)
  if (
    hh.Effects[THogEffect.heArtillery] === 0 &&
    wasJumping &&
    TestCollisionXwithGear(HHGear, hwSign(HHGear.dX)) !== 0
  )
    HHGear.dX = SetLittle(HHGear.dX)
  if (hh.Gear !== null) doStepHedgehogMoving(HHGear)
  if ((HHGear.State & (gstMoving | gstDrowning)) === 0) {
    AddCI(HHGear)
    GHStepTicks = wasJumping ? 410 : 95
  }
}

const multiShootGuns = new Set([TAmmoType.amShotgun, TAmmoType.amDEagle, TAmmoType.amSniperRifle])

// uGearsHedgehog.pas:1290 AllInactive bookkeeping
function drivenInactive(HHGear: TGear, hh: THedgehog): void {
  if (!vars.isInMultiShoot) vars.AllInactive = false
  else if (multiShootGuns.has(hh.CurAmmoType)) HHGear.Message &= gmPrecise
  const cur = vars.CurrentHedgehog as THedgehog
  if ((propz(cur.CurAmmoType) & ammoprop_Utility) !== 0 && vars.isInMultiShoot) {
    vars.AllInactive = true
  } else if (!vars.isInMultiShoot) {
    vars.AllInactive = false
  }
}

// uGearsHedgehog.pas:1290 crate pickup check and auto parachute
function drivenPickup(HHGear: TGear, hh: THedgehog): void {
  if (
    (HHGear.State & gstMoving) !== 0 ||
    GHStepTicks === cHHStepTicks ||
    vars.CurAmmoGear !== null
  ) {
    if (
      vars.CurAmmoGear === null &&
      hwGt(HHGear.dY, _0_39) &&
      hh.CurAmmoType === TAmmoType.amParachute
    ) {
      HHGear.Message |= gmAttack
    }
    // shortcut: PickUp of crates arrives with crates (Phase 5); CheckGearNear keeps the Pascal call
    CheckGearNear(HHGear, TGearType.gtCase, 36, 36)
  }
}

// uGearsHedgehog.pas:1290 attack key handling
function drivenAttack(HHGear: TGear, hh: THedgehog): void {
  const cag = vars.CurAmmoGear
  if (cag === null) {
    if ((HHGear.Message & gmAttack) !== 0 || (HHGear.State & gstAttacking) !== 0) Attack(HHGear)
  } else if (
    (propz(cag.AmmoType) & ammoprop_AltAttack) !== 0 &&
    (HHGear.Message & gmLJump) !== 0 &&
    (propz(hh.CurAmmoType) & ammoprop_AltUse) !== 0
  ) {
    Attack(HHGear)
    HHGear.Message &= ~gmLJump
  }
}

// uGearsHedgehog.pas:1290 slot/weapon/timer selection
function drivenSelect(HHGear: TGear, hh: THedgehog): void {
  const cag2 = vars.CurAmmoGear
  if (cag2 === null || (propz(cag2.AmmoType) & ammoprop_AltAttack) !== 0) {
    if ((HHGear.Message & gmSlot) !== 0 && ChangeAmmo(HHGear)) ApplyAmmoChanges(hh)
    if ((HHGear.Message & gmWeapon) !== 0) HHSetWeapon(HHGear)
    if ((HHGear.Message & gmTimer) !== 0) HHSetTimer(HHGear)
  }
}

// uGearsHedgehog.pas:1290
export function doStepHedgehogDriven(HHGear: TGear): void {
  const hh = hhOf(HHGear)
  drivenInactive(HHGear, hh)
  if (
    vars.TurnTimeLeft === 0 ||
    HHGear.Damage > 0 ||
    HHGear.Health === 0 ||
    (gf(gfKing) && !hh.Team.hasKing)
  ) {
    endDrivenTurn(HHGear, hh)
    return
  }
  if ((HHGear.State & gstAnimation) !== 0) {
    stepAnimation(HHGear, hh)
    return
  }
  drivenPickup(HHGear, hh)
  drivenAttack(HHGear, hh)
  drivenSelect(HHGear, hh)
  if (vars.CurAmmoGear !== null) {
    vars.CurAmmoGear.Message = HHGear.Message
    return
  }
  HedgehogChAngle(HHGear)
  if ((HHGear.State & gstMoving) !== 0) {
    drivenMoving(HHGear, hh)
    return
  }
  if (!(vars.isInMultiShoot && multiShootGuns.has(hh.CurAmmoType)) && hh.Gear !== null) {
    if (GHStepTicks > 0) GHStepTicks--
    if (GHStepTicks === 0) HedgehogStep(HHGear)
  }
}

// uGearsHedgehog.pas:1462 hog with Health 0 after all gears settled
function killHog(Gear: TGear): void {
  const hh = hhOf(Gear)
  Gear.Timer = 0
  vars.FollowGear = Gear
  vars.PrvInactive = false
  vars.AllInactive = false
  if ((Gear.State & gstHHGone) === 0) {
    hh.Effects[THogEffect.hePoisoned] = 0
    if (hh.Effects[THogEffect.heResurrectable] === 0) {
      Gear.State = (Gear.State | gstHHDeath) & ~gstAnimation
      Gear.doStep = doStepHedgehogDead
      emit({ type: "caption", text: hh.King ? `${hh.Name} (king) died` : `${hh.Name} died` })
    } else ResurrectHedgehog(Gear)
  } else {
    Gear.State &= ~gstAnimation
    Gear.doStep = doStepHedgehogGone
    emit({ type: "caption", text: `${hh.Name} is gone` })
  }
}

// uGearsHedgehog.pas:1450
export function doStepHedgehogFree(Gear: TGear): void {
  const prevState = Gear.State
  doStepHedgehogMoving(Gear)
  if (gone(Gear)) return
  if ((Gear.State & (gstMoving | gstDrowning)) !== 0) {
    if (Gear.Damage > 0) CalcRotationDirAngle(Gear)
    vars.AllInactive = false
    return
  }
  if (Gear.Health === 0) {
    if (vars.PrvInactive || gf(gfInfAttack)) killHog(Gear)
    return
  }
  if (!freeWait(Gear, prevState)) return
  vars.AllInactive = false
}

// uGearsHedgehog.pas:1450 wait timer, false = hog became inactive
function freeWait(Gear: TGear, prevState: number): boolean {
  if ((Gear.State & gstWait) === 0 && prevState !== Gear.State) {
    Gear.State |= gstWait
    Gear.Timer = 150
  } else if (Gear.Timer === 0) {
    Gear.State &= ~(gstWait | gstLoser | gstAttacked | gstNotKickable | gstChooseTarget)
    if (!vars.GameOver) Gear.State &= ~gstWinner
    if (hhOf(Gear).Effects[THogEffect.heFrozen] === 0) Gear.Active = false
    AddCI(Gear)
    return false
  } else {
    Gear.Timer--
  }
  return true
}

// uGearsHedgehog.pas:1566 world edge wrap
function hogWorldWrap(Gear: TGear, tX: hwFloat): void {
  const s = landState
  const cag = vars.CurAmmoGear
  if (
    s.WorldEdge !== TWorldEdge.weBounce &&
    Gear === vars.CurrentHedgehog?.Gear &&
    cag?.Kind === TGearType.gtRope &&
    !isZero(cag.Elasticity)
  ) {
    cag.PortalCounter = 1
  }
  if (
    s.WorldEdge === TWorldEdge.weWrap &&
    (TestCollisionXwithGear(Gear, 1) !== 0 || TestCollisionXwithGear(Gear, -1) !== 0) &&
    (Gear.State & gstNotKickable) === 0
  ) {
    Gear.X = int2hwFloat(hwRound(tX) > s.leftX + Gear.Radius * 2 ? s.rightX : s.leftX)
    Gear.dX = hw(Gear.dX.isNegative, 0, 0)
    Gear.State |= gstCollision
  }
}

// uGearsHedgehog.pas:1566
export function doStepHedgehog(Gear: TGear): void {
  const hh = hhOf(Gear)
  if (!hh.Unplaced) CheckGearDrowning(Gear)
  if (gone(Gear)) return
  const tX = Gear.X
  if (WorldWrap(Gear)) hogWorldWrap(Gear, tX)
  vars.CheckSum = (vars.CheckSum ^ hh.BotLevel) >>> 0
  if ((Gear.Message & gmDestroy) !== 0) {
    DeleteGear(Gear)
    return
  }
  if (vars.GameTicks % 128 === 0) CheckIce(Gear)
  const fr = hh.Effects[THogEffect.heFrozen]
  if (vars.GameTicks % 10 === 0 && fr > 0 && fr < 256) hh.Effects[THogEffect.heFrozen] = fr - 1
  if ((Gear.State & gstHHDriven) === 0) doStepHedgehogFree(Gear)
  else if (hh.Team.hasGone) TeamGoneEffect(hh.Team)
  else doStepHedgehogDriven(Gear)
}

// uGearsHedgehog.pas:217 timer in ticks, or MSGPARAM_INVALID if not timerable
function HHGetTimer(Gear: TGear): number {
  const w = GetCurAmmoEntry(hhOf(Gear))
  return (w.Propz & ammoprop_Timerable) === 0 ? MSGPARAM_INVALID : w.Timer
}

// uGearsHedgehog.pas:229 (MSGPARAM_INVALID read as LongInt is -1)
export function HHGetTimerMsg(Gear: TGear): number {
  const timer = HHGetTimer(Gear) | 0 // NOSONAR LongInt wrap
  return timer > -1 ? Math.trunc(timer / 1000) : MSGPARAM_INVALID
}

// uGearsHedgehog.pas:241
function HHGetBounciness(Gear: TGear): number {
  const w = GetCurAmmoEntry(hhOf(Gear))
  return (w.Propz & ammoprop_SetBounce) === 0 ? MSGPARAM_INVALID : w.Bounciness
}

// uGearsHedgehog.pas:253
export function HHGetBouncinessMsg(Gear: TGear): number {
  const bounciness = HHGetBounciness(Gear) | 0 // NOSONAR LongInt wrap
  if (bounciness > -1) {
    const i = bouncinessLevels.indexOf(bounciness)
    if (i >= 0) return i + 1
  }
  return MSGPARAM_INVALID
}

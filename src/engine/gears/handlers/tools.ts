// Port of uGearsHandlersMess.pas: utility weapons (parachute, girder, teleport, hog switcher).

import { ApplyAmmoChanges, GetAmmoEntry, OnUsedAmmo } from "../../ammos.ts"
import { DeleteCI, TestCollisionXwithGear, TestCollisionYwithGear } from "../../collisions.ts"
import {
  ammoprop_AltUse,
  cCurrHHZ,
  cHHRadius,
  cHHZ,
  gfInfAttack,
  gmAddToList,
  gmAttack,
  gmDestroy,
  gmDown,
  gmLeft,
  gmPrecise,
  gmRemoveFromList,
  gmRight,
  gmSwitch,
  gmUp,
  gstAnimation,
  gstAttacked,
  gstAttacking,
  gstChooseTarget,
  gstDrowning,
  gstHHDeath,
  gstHHDriven,
  gstHHHJump,
  gstHHJumping,
  gstMoving,
  gstWait,
  lfBouncy,
  lfIce,
  NoPointX,
} from "../../consts.ts"
import { GetEventString, TEventId } from "../../eventStrings.ts"
import { emit, PlaySound, StopSoundChan } from "../../events.ts"
import {
  Distance,
  hwAdd,
  type hwFloat,
  hwMulI,
  hwNeg,
  hwRound,
  hwSign,
  hwSub,
  int2hwFloat,
  isZero,
  SignAs,
} from "../../fixed.ts"
import { _0, _1, cLittle } from "../../fixedConsts.ts"
import { landState } from "../../land/land.ts"
import { CheckGearsUnderSprite, spriteFrameSize, TryPlaceOnLand } from "../../land/placement.ts"
import { themeState } from "../../land/theme.ts"
import { RecountTeamHealth, SwitchCurrentHedgehog } from "../../teams.ts"
import {
  TAmmoType,
  TGearType,
  THogEffect,
  TSound,
  TSprite,
  TVisualGearType,
  TWorldEdge,
} from "../../types.ts"
import { vars } from "../../variables.ts"
import { AddVisualGear } from "../../visual/visualGears.ts"
import type { TGear, THedgehog, TTeam } from "../gear.ts"
import { AfterAttack, doStepHedgehogMoving } from "../hedgehog.ts"
import { AddGear, DeleteGear } from "../list.ts"
import { CalcWorldWrap, CheckGearDrowning, GearsNear, SetAllHHToActive } from "../utils.ts"
import { doStepIdle } from "./melee.ts"

// uGearsHandlersMess.pas:3009 hog drifts down under the canopy, steered by Left/Right/Up/Down
export function doStepParachuteWork(Gear: TGear): void {
  const hh = Gear.Hedgehog as THedgehog
  const HHGear = hh.Gear as TGear
  Gear.Timer++
  if (
    TestCollisionYwithGear(HHGear, 1) !== 0 ||
    (HHGear.State & gstHHDriven) === 0 ||
    CheckGearDrowning(HHGear) ||
    (Gear.Message & gmAttack) !== 0
  ) {
    HHGear.Message = 0
    HHGear.dX = SignAs(cLittle, Gear.Tag === 1 ? _1 : hwNeg(_1))
    HHGear.dY = _0
    HHGear.State |= gstMoving
    if (
      GetAmmoEntry(hh, TAmmoType.amParachute).Count >= 1 &&
      ((vars.Ammoz[hh.CurAmmoType]?.Ammo.Propz ?? 0) & ammoprop_AltUse) !== 0 &&
      hh.MultiShootAttacks === 0
    )
      hh.CurAmmoType = TAmmoType.amParachute
    vars.isCursorVisible = false
    ApplyAmmoChanges(hh)
    DeleteGear(Gear)
    return
  }
  let deltaX = hwMulI(vars.cWindSpeed, 200)
  let deltaY = _0
  if ((Gear.Message & gmLeft) !== 0) deltaX = hwSub(deltaX, hwMulI(vars.cMaxWindSpeed, 80))
  else if ((Gear.Message & gmRight) !== 0) deltaX = hwAdd(deltaX, hwMulI(vars.cMaxWindSpeed, 80))
  if ((Gear.Message & gmUp) !== 0) deltaY = hwSub(deltaY, hwMulI(vars.cGravity, 40))
  else if ((Gear.Message & gmDown) !== 0) deltaY = hwAdd(deltaY, hwMulI(vars.cGravity, 40))
  HHGear.X = hwAdd(HHGear.X, deltaX)
  // don't drift into obstacles
  if (TestCollisionXwithGear(HHGear, hwSign(deltaX)) !== 0) {
    HHGear.X = hwSub(HHGear.X, int2hwFloat(hwSign(deltaX)))
    deltaX = _0
  }
  deltaY = hwAdd(deltaY, hwMulI(vars.cGravity, 100))
  HHGear.Y = hwAdd(HHGear.Y, deltaY)
  HHGear.dX = deltaX
  HHGear.dY = deltaY
  Gear.X = HHGear.X
  Gear.Y = HHGear.Y
}

// uGearsHandlersMess.pas:3075
export function doStepParachute(Gear: TGear): void {
  const HHGear = (Gear.Hedgehog as THedgehog).Gear as TGear
  DeleteCI(HHGear)
  AfterAttack()
  // make sure hog doesn't end up facing in wrong direction due to high jump
  if ((HHGear.State & gstHHHJump) !== 0)
    HHGear.dX = { ...HHGear.dX, isNegative: !HHGear.dX.isNegative }
  HHGear.State &= ~(gstAttacking | gstAttacked | gstMoving | gstHHJumping | gstHHHJump)
  HHGear.Message &= ~gmAttack
  Gear.doStep = doStepParachuteWork
  Gear.Message = HHGear.Message
  doStepParachuteWork(Gear)
}

// uGearsHandlersMess.pas:3295 place the girder at Target if it fits (else back to target choosing)
function girderDistFail(Gear: TGear, HHGear: TGear): boolean {
  const s = landState
  // the direct distance uses the hog's exact X, the wrapped ones its rounded X
  const dist = (x: hwFloat): number =>
    hwRound(
      Distance(hwSub(int2hwFloat(Gear.Target.X), x), hwSub(int2hwFloat(Gear.Target.Y), HHGear.Y)),
    )
  const hx = hwRound(HHGear.X)
  const max = vars.cBuildMaxDist
  return (
    max > 0 &&
    dist(HHGear.X) > max &&
    (s.WorldEdge !== TWorldEdge.weWrap ||
      (dist(int2hwFloat(s.rightX + (hx - s.leftX))) > max &&
        dist(int2hwFloat(s.leftX - (s.rightX - hx))) > max))
  )
}

export function doStepGirder(Gear: TGear): void {
  vars.AllInactive = false
  const HHGear = (Gear.Hedgehog as THedgehog).Gear as TGear
  const spr = (vars.Ammoz[Gear.AmmoType] as (typeof vars.Ammoz)[number]).PosSprite
  const { w, h } = spriteFrameSize(spr)
  const tx = Gear.Target.X - Math.trunc(w / 2)
  const ty = Gear.Target.Y - Math.trunc(h / 2)
  let LandFlags = 0
  if (Gear.AmmoType === TAmmoType.amRubber) LandFlags = lfBouncy
  else if (themeState.cIce) LandFlags = lfIce
  const distFail = girderDistFail(Gear, HHGear)
  if (
    distFail ||
    CheckGearsUnderSprite(spr, tx, ty, Gear.State) ||
    !TryPlaceOnLand(tx, ty, spr, { Frame: Gear.State, doPlace: true, LandFlags })
  ) {
    PlaySound(TSound.sndDenied)
    if (!distFail) AddVisualGear(Gear.Target.X, Gear.Target.Y, TVisualGearType.vgtNoPlaceWarn, 1)
    HHGear.Message &= ~gmAttack
    HHGear.State &= ~gstAttacking
    HHGear.State |= gstChooseTarget
    vars.isCursorVisible = true
    DeleteGear(Gear)
  } else {
    PlaySound(TSound.sndPlaced)
    DeleteGear(Gear)
    AfterAttack()
  }
  HHGear.State &= ~(gstAttacking | gstAttacked)
  HHGear.Message &= ~gmAttack
}

// uGearsHandlersMess.pas:3351 hog lands after the warp
function doStepTeleportAfter(Gear: TGear): void {
  const HHGear = (Gear.Hedgehog as THedgehog).Gear
  if (HHGear !== null) doStepHedgehogMoving(HHGear)
  // if not infattack mode wait for hedgehog finish falling to collect cases
  if (
    (landState.GameFlags & gfInfAttack) !== 0 ||
    HHGear === null ||
    (HHGear.State & gstMoving) === 0 ||
    HHGear.Damage > 0 ||
    (HHGear.State & gstDrowning) !== 0
  ) {
    DeleteGear(Gear)
    AfterAttack()
  }
}

// uGearsHandlersMess.pas:3369 vanish/appear animation (11 frames of 65 ticks)
function doStepTeleportAnim(Gear: TGear): void {
  const HHGear = (Gear.Hedgehog as THedgehog).Gear
  if (HHGear === null || HHGear.Damage > 0) {
    DeleteGear(Gear)
    AfterAttack()
    return
  }
  Gear.Timer++
  if (Gear.Timer === 65) {
    Gear.Timer = 0
    Gear.Pos++
    if (Gear.Pos === 11) Gear.doStep = doStepTeleportAfter
  }
}

// uGearsHandlersMess.pas:3387 search a free spot up to cHHRadius above the target
export function doStepTeleport(Gear: TGear): void {
  vars.AllInactive = false
  const HHGear = (Gear.Hedgehog as THedgehog).Gear
  if (HHGear === null) {
    DeleteGear(Gear)
    return
  }
  const s = landState
  const { w, h } = spriteFrameSize(TSprite.sprHHTelepMask)
  let lx = Gear.Target.X - Math.trunc(w / 2)
  if (s.WorldEdge !== TWorldEdge.weBounce) lx = CalcWorldWrap(lx, Math.trunc(w / 2))
  const ty = Gear.Target.Y - Math.trunc(h / 2)
  const oy = Gear.Target.Y
  let valid = false
  for (let y = ty; y >= ty - cHHRadius; y--) {
    if (TryPlaceOnLand(lx, y, TSprite.sprHHTelepMask, { doPlace: false, outOfMap: !s.hasBorder })) {
      valid = true
      break
    }
    Gear.Target.Y--
  }
  if (s.WorldEdge === TWorldEdge.weBounce && (Gear.Target.X < s.leftX || Gear.Target.X > s.rightX))
    valid = false
  if (valid) {
    DeleteCI(HHGear)
    SetAllHHToActive()
    Gear.doStep = doStepTeleportAnim
    // copy old HH position and direction to Gear (needed to draw the vanishing hog)
    Gear.dX = HHGear.dX
    // retrieve the cursor direction (it was previously copied to X so it doesn't get lost)
    HHGear.dX = { ...HHGear.dX, isNegative: !isZero(Gear.X) }
    Gear.X = HHGear.X
    Gear.Y = HHGear.Y
    HHGear.X = int2hwFloat(Gear.Target.X)
    HHGear.Y = int2hwFloat(Gear.Target.Y)
    HHGear.State |= gstMoving
    const hh = Gear.Hedgehog as THedgehog
    if (!hh.Unplaced) Gear.State |= gstAnimation
    hh.Unplaced = false
    vars.isCursorVisible = false
    PlaySound(TSound.sndWarp)
  } else {
    HHGear.Message &= ~gmAttack
    HHGear.State &= ~gstAttacking
    HHGear.State |= gstChooseTarget
    vars.isCursorVisible = true
    AddVisualGear(Gear.Target.X, oy, TVisualGearType.vgtNoPlaceWarn, 1)
    DeleteGear(Gear)
    PlaySound(TSound.sndDenied)
    return
  }
  Gear.Target.X = NoPointX
}

// uGearsHandlersMess.pas:3466 next living, unhurt, unfrozen hog of the current team
function nextSwitchHog(switchDir: number): void {
  const team = vars.CurrentTeam as TTeam
  const ok = (hh: THedgehog): boolean =>
    hh.Gear !== null &&
    hh.Gear.Damage === 0 &&
    hh.Gear.Health > 0 &&
    (hh.Gear.State & gstHHDeath) === 0 &&
    hh.Effects[THogEffect.heFrozen] === 0
  do team.CurrHedgehog = (team.CurrHedgehog + switchDir) % team.HedgehogsNumber
  while (!ok(team.Hedgehogs[team.CurrHedgehog] as THedgehog))
  SwitchCurrentHedgehog(team.Hedgehogs[team.CurrHedgehog] as THedgehog)
}

// uGearsHandlersMess.pas:3466 hand control to the next hog (gmPrecise: backwards)
function switchHog(Gear: TGear, prev: TGear): TGear {
  const HHGear = prev
  HHGear.Message &= ~gmSwitch
  Gear.Message &= ~gmSwitch
  let switchDir = 1
  if ((Gear.Message & gmPrecise) !== 0) {
    HHGear.Message &= ~gmPrecise
    switchDir = (vars.CurrentTeam as TTeam).HedgehogsNumber - 1
  }
  const State = HHGear.State
  if ((HHGear.State & gstMoving) === 0) HHGear.Active = false
  HHGear.State &= gstMoving
  HHGear.Z = cHHZ
  HHGear.Message |= gmRemoveFromList | gmAddToList
  PlaySound(TSound.sndSwitchHog)
  nextSwitchHog(switchDir)
  const next = (vars.CurrentHedgehog as THedgehog).Gear as TGear
  next.State = State
  next.Active = true
  vars.FollowGear = next
  next.Z = cCurrHHZ
  if (switchDir !== 1) next.Message |= gmPrecise
  next.Message |= gmRemoveFromList | gmAddToList
  return next
}

// uGearsHandlersMess.pas:3466 (bShowSwitcher / AmmoMenuInvalidated are render-only, not kept)
export function doStepSwitcherWork(Gear: TGear): void {
  vars.AllInactive = false
  if ((Gear.Message & ~(gmSwitch | gmPrecise)) !== 0 || vars.TurnTimeLeft === 0) {
    ApplyAmmoChanges(Gear.Hedgehog as THedgehog)
    ApplyAmmoChanges(((vars.CurrentHedgehog as THedgehog).Gear as TGear).Hedgehog as THedgehog)
    DeleteGear(Gear)
    return
  }
  let HHGear = (vars.CurrentHedgehog as THedgehog).Gear as TGear
  if ((Gear.Message & gmSwitch) !== 0) HHGear = switchHog(Gear, HHGear)
  doStepHedgehogMoving(HHGear)
  Gear.X = HHGear.X
  Gear.Y = HHGear.Y
}

// uGearsHandlersMess.pas:3540
export function doStepSwitcher(Gear: TGear): void {
  Gear.doStep = doStepSwitcherWork
  const HHGear = (Gear.Hedgehog as THedgehog).Gear as TGear
  OnUsedAmmo(HHGear.Hedgehog as THedgehog)
  HHGear.State &= ~gstAttacking
  HHGear.Message &= ~(gmAttack | gmSwitch)
}

// uGearsHandlersMess.pas:6162 hog Health is drained into the graves, which turn into hogs on release
function resurrectorFeed(Gear: TGear, graves: TGear[]): boolean {
  const hh = Gear.Hedgehog as THedgehog
  const HHGear = hh.Gear as TGear
  if ((Gear.Message & gmAttack) === 0 || HHGear.Health <= 0 || vars.TurnTimeLeft <= 0) return false
  if (graves.length <= Gear.Tag) Gear.Tag = 0
  HHGear.Health--
  if (HHGear.Health === 0 && HHGear.Damage === 0) HHGear.Damage = 1
  RecountTeamHealth(hh.Team)
  ;(graves[Gear.Tag] as TGear).Health++
  Gear.Tag++
  return true
}

// uGearsHandlersMess.pas:6162 (resurrect loop body)
function resurrectGrave(grave: TGear): void {
  const resgear = AddGear(
    hwRound(grave.X),
    hwRound(grave.Y),
    TGearType.gtHedgehog,
    gstWait,
    _0,
    _0,
    0,
    grave.Pos,
  )
  const rh = grave.Hedgehog as THedgehog
  resgear.Hedgehog = rh
  resgear.Health = grave.Health
  rh.Gear = resgear
  grave.Message |= gmDestroy
  grave.Active = true
  RecountTeamHealth(rh.Team)
  rh.Effects[THogEffect.heResurrected] = 1
  if (rh.King) rh.Team.hasKing = true
  // a revived hog revives its clan
  const clan = rh.Team.Clan
  if (clan !== null) {
    clan.DeathLogged = false
    if (!rh.Team.Passive) clan.Passive = false
  }
  emit({ type: "caption", text: GetEventString(TEventId.eidResurrected, rh.Name) })
  // shortcut: zombie hat for hat-less hogs (LoadHedgehogHat 'Reserved/Zombie') not ported, add with Reserved/ hats
}

function resurrectorDone(Gear: TGear): void {
  StopSoundChan(Gear.SoundChannel)
  Gear.Timer = 250
  Gear.doStep = doStepIdle
}

// uGearsHandlersMess.pas:6162
export function doStepResurrectorWork(Gear: TGear): void {
  vars.AllInactive = false
  const hh = Gear.Hedgehog as THedgehog
  const HHGear = hh.Gear
  // the caster's hog is gone: end the work (stops the sound, idles out, then deletes)
  if (HHGear === null) {
    resurrectorDone(Gear)
    return
  }
  if ((Gear.Message & gmUp) === 0 ? (vars.GameTicks & 0x1_ff) !== 0 : (vars.GameTicks & 0xf) !== 0)
    return
  if (Gear.Power < 45) {
    Gear.Power++
    if (TestCollisionYwithGear(HHGear, -1) === 0) HHGear.Y = hwSub(HHGear.Y, _1)
  }
  const graves = GearsNear(Gear.X, Gear.Y, TGearType.gtGrave, Gear.Radius)
  if (graves.length === 0) {
    resurrectorDone(Gear)
    return
  }
  if (resurrectorFeed(Gear, graves)) return
  for (const g of graves) if (g.Health > 0) resurrectGrave(g)
  HHGear.dY = _0
  HHGear.dX = _0
  doStepHedgehogMoving(HHGear)
  resurrectorDone(Gear)
}

// uGearsHandlersMess.pas:6247
export function doStepResurrector(Gear: TGear): void {
  vars.AllInactive = false
  const graves = GearsNear(Gear.X, Gear.Y, TGearType.gtGrave, Gear.Radius)
  if (graves.length === 0) {
    resurrectorDone(Gear)
    return
  }
  for (const g of graves) {
    ;(g.Hedgehog as THedgehog).Gear = null
    g.Health = 0
  }
  Gear.doStep = doStepResurrectorWork
  resurrectorFeed(Gear, graves)
}

// Port of uGearsHandlersMess.pas doStepTardis*: the hog leaves the game for some turns and warps back.

import { DeleteCI } from "../../collisions.ts"
import {
  cHHZ,
  gmAttack,
  gmRemoveFromList,
  gstAnimation,
  gstAttacked,
  gstAttacking,
  gstDrowning,
  gstHHDeath,
  gstHHDriven,
  gstHHGone,
  gstInvisible,
  gstMoving,
} from "../../consts.ts"
import { GetEventString, TEventId } from "../../eventStrings.ts"
import { emit, LoopSound, PlaySound, StopSoundChan } from "../../events.ts"
import { hwRound } from "../../fixed.ts"
import { landState } from "../../land/land.ts"
import { GetRandom } from "../../random.ts"
import { RestoreHog } from "../../teams.ts"
import { TSound, TVisualGearType } from "../../types.ts"
import { vars } from "../../variables.ts"
import { AddVisualGear } from "../../visual/visualGears.ts"
import type { TGear, THedgehog } from "../gear.ts"
import { AfterAttack } from "../hedgehog.ts"
import { DeleteGear } from "../list.ts"
import { FindPlace } from "../utils.ts"

// uGearsUtils.pas:1324 living (not drowning, not about to die) hogs of the hog's clan
function clanAliveCount(HH: THedgehog): number {
  let cnt = 0
  const clan = HH.Team?.Clan
  if (!clan) return 0
  for (let j = 0; j < clan.TeamsNumber; j++) {
    const team = clan.Teams[j]
    for (let i = 0; i < (team?.HedgehogsNumber ?? 0); i++) {
      const g = team?.Hedgehogs[i]?.Gear
      if (g && (g.State & gstDrowning) === 0 && g.Health > g.Damage) cnt++
    }
  }
  return cnt
}

// uGearsUtils.pas:1324 not for the last hog of a clan, kings or in sudden death
export function CanUseTardis(HHGear: TGear | null): boolean {
  const HH = HHGear?.Hedgehog
  if (!HH || HH.King || vars.SuddenDeathActive) return false
  return clanAliveCount(HH) >= 2
}

// uGearsHandlersMess.pas:263
function HideHog(HH: THedgehog): void {
  const g = HH.Gear
  if (g === null) return
  DeleteCI(g)
  if (vars.FollowGear === g) vars.FollowGear = null
  if (vars.lastGearByUID === g) vars.lastGearByUID = null
  g.Message |= gmRemoveFromList
  g.Z = cHHZ
  g.Active = false
  g.State &= ~(gstHHDriven | gstAttacking | gstAttacked)
  g.Message &= ~gmAttack
  HH.GearHidden = g
  HH.Gear = null
  AddVisualGear(0, 0, TVisualGearType.vgtTeamHealthSorter)
}

const gone = gstMoving | gstHHDeath | gstHHGone | gstDrowning

// doStepTardisWarp: Tag 1 once the hog took damage, moved, died or vanished
function tardisCheckHog(Gear: TGear, HH: THedgehog): void {
  const hg = HH.Gear
  if (hg !== null) {
    if (hg.Damage !== 0 || hg.Health === 0 || (hg.State & gone) !== 0) {
      Gear.Tag = 1
      hg.State &= ~gstAttacking
      hg.Message &= ~gmAttack
      AfterAttack()
    }
  } else if (HH.GearHidden === null) {
    Gear.Tag = 1
  }
  if (Gear.Tag === 1 && Gear === vars.CurAmmoGear) vars.CurAmmoGear = null
}

// doStepTardisWarp Pos 2, first tick: hide the visible hog or restore the hidden one
function tardisSwap(Gear: TGear, HH: THedgehog): void {
  if (HH.Gear !== null && (HH.Gear.State & gstInvisible) === 0) {
    if (Gear.Tag === 0) AfterAttack()
    if (Gear === vars.CurAmmoGear) vars.CurAmmoGear = null
    if (Gear.Tag === 0) HideHog(HH)
  } else if (HH.GearHidden !== null) {
    RestoreHog(HH)
    emit({ type: "caption", text: GetEventString(TEventId.eidTimeTravelEnd, HH.Name) })
  }
}

// doStepTardisWarp Pos 2: pause at full power
function tardisPause(Gear: TGear, HH: THedgehog): void {
  StopSoundChan(Gear.SoundChannel)
  Gear.SoundChannel = -1
  if (Gear.Timer === 0) tardisSwap(Gear, HH)
  Gear.Timer++
  if (Gear.Timer > 2000 && vars.GameTicks % 2000 === 1000) {
    Gear.SoundChannel = LoopSound(TSound.sndTardis)
    Gear.Pos = 3
  }
}

// doStepTardisWarp Pos 1/3: fade in/out (Power), hog waves at Power 172
function tardisFade(Gear: TGear, HH: THedgehog): void {
  if (Gear.Pos === 1 && (vars.GameTicks & 0x1f) === 0 && Gear.Power < 255) {
    Gear.Power++
    if (Gear.Power === 172 && HH.Gear !== null && Gear.Tag === 0) {
      HH.Gear.State |= gstAnimation
      HH.Gear.Tag = 2
      HH.Gear.Timer = 0
      HH.Gear.Pos = 0
    }
  }
  if (Gear.Pos === 3 && (vars.GameTicks & 0x1f) === 0 && Gear.Power > 0) Gear.Power--
  if (Gear.Pos === 1 && Gear.Power === 255 && vars.GameTicks % 2000 === 1000) Gear.Pos = 2
}

// doStepTardisWarp Pos 4: wait in the time vortex, warp back when the time is up or the clan needs the hog
function tardisAway(Gear: TGear, HH: THedgehog): void {
  const cnt = clanAliveCount(HH)
  if (cnt !== 0 && !vars.SuddenDeathDmg && Gear.Timer !== 0) {
    if (vars.CurrentHedgehog?.Team?.Clan === HH.Team?.Clan) Gear.Timer--
    return
  }
  // a failed placement clears the hidden gear (Pascal var param set to nil)
  if (HH.GearHidden !== null)
    HH.GearHidden = FindPlace(HH.GearHidden, false, 0, landState.LAND_WIDTH, true)
  if (HH.GearHidden !== null) {
    Gear.X = HH.GearHidden.X
    Gear.Y = HH.GearHidden.Y
  }
  Gear.Timer = 0
  if (HH.GearHidden !== null && cnt === 0) {
    // emergency jump back: the team needs you
    AddVisualGear(hwRound(Gear.X), hwRound(Gear.Y), TVisualGearType.vgtExplosion)
    Gear.Pos = 2
    Gear.Power = 255
  } else {
    Gear.SoundChannel = LoopSound(TSound.sndTardis)
    Gear.Pos = 1
    Gear.Power = 0
  }
}

// uGearsHandlersMess.pas:6337 Pos: 1 warp in, 2 pause (hide/restore), 3 warp out, 4 away
function doStepTardisWarp(Gear: TGear): void {
  const HH = Gear.Hedgehog as THedgehog
  if (Gear.Tag === 0) tardisCheckHog(Gear, HH)
  if (Gear.Pos === 2) tardisPause(Gear, HH)
  tardisFade(Gear, HH)
  if (Gear.Pos === 3 && Gear.Power === 0) {
    StopSoundChan(Gear.SoundChannel)
    Gear.SoundChannel = -1
    if (HH.GearHidden === null) {
      DeleteGear(Gear)
      return
    }
    Gear.Pos = 4
    // This condition might need tweaking
    Gear.Timer = GetRandom(vars.cHedgehogTurnTime * vars.TeamsCount) + vars.cHedgehogTurnTime
  }
  if (Gear.Pos === 4) tardisAway(Gear, HH)
}

// uGearsHandlersMess.pas:6463
export function doStepTardis(Gear: TGear): void {
  const HH = Gear.Hedgehog as THedgehog
  if (!CanUseTardis(HH.Gear)) {
    const hg = HH.Gear as TGear
    hg.Message &= ~gmAttack
    hg.State &= ~gstAttacking
    PlaySound(TSound.sndDenied)
    DeleteGear(Gear)
    return
  }
  Gear.SoundChannel = LoopSound(TSound.sndTardis)
  Gear.doStep = doStepTardisWarp
}

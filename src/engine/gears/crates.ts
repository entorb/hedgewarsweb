// Crates: uGearsUtils.pas SpawnBoxOfSmth/GetAmmo/GetUtility/PlayBoxSpawnTaunt, uGearsHedgehog.pas
// PickUp/AddPickup, uGearsHandlersMess.pas doStepAddAmmo (ammo type is rolled on pickup).

import { i18n } from "../../data/i18n.ts"
import { AddAmmo, ammoName } from "../ammos.ts"
import {
  AMMO_INFINITE,
  ammoprop_Utility,
  cCaseHealthRadius,
  EXPLAutoSound,
  EXPLNoDamage,
  EXPLPoisoned,
  gfInvulnerable,
  gmDestroy,
  gstFrozen,
  gstInvisible,
  gsttmpFlag,
  posCaseAmmo,
  posCaseExplode,
  posCaseHealth,
  posCasePoison,
  posCaseUtility,
} from "../consts.ts"
import { GetEventString, TEventId } from "../eventStrings.ts"
import { AddVoice, emit, PlaySound, visualRandom } from "../events.ts"
import { hwAbs, hwMul, hwRound, hwSub, int2hwFloat } from "../fixed.ts"
import { _0, _90, _360 } from "../fixedConsts.ts"
import { landState } from "../land/land.ts"
import { AddRandomness, GetRandom, GetRandomf } from "../random.ts"
import { RecountTeamHealth } from "../teams.ts"
import { TAmmoType, TGearType, THogEffect, TSound, TVisualGearType } from "../types.ts"
import { vars } from "../variables.ts"
import { AddVisualGear } from "../visual/visualGears.ts"
import type { TGear, THedgehog } from "./gear.ts"
import { AddGear, DeleteGear } from "./list.ts"
import { CountGears, doMakeExplosion, FindPlace, HHHeal, IncHogHealth } from "./utils.ts"

const HighAmmo = TAmmoType.amMinigun
const isUtility = (a: TAmmoType): boolean =>
  ((vars.Ammoz[a]?.Ammo.Propz ?? 0) & ammoprop_Utility) !== 0
const prob = (a: TAmmoType): number => vars.Ammoz[a]?.Probability ?? 0

// weighted pick over the ammo types matching `ok` (Pascal: i starts at Low = amNothing, inc first)
function pickWeighted(ok: (a: TAmmoType) => boolean): TAmmoType {
  let tot = 0
  for (let a = 0; a <= HighAmmo; a++) if (ok(a)) tot += prob(a)
  let i = TAmmoType.amNothing
  if (tot <= 0) return i
  let t = GetRandom(tot)
  while (t >= 0) {
    i++
    if (ok(i)) t -= prob(i)
  }
  return i
}

// uGearsUtils.pas:1729
export const GetAmmo = (): TAmmoType => pickWeighted((a) => !isUtility(a))

// uGearsUtils.pas:1754 (no hog switch for one-hog teams)
export const GetUtility = (hh: THedgehog | null): TAmmoType =>
  pickWeighted(
    (a) =>
      isUtility(a) &&
      ((hh?.Team.HedgehogsNumber ?? 0) > 1 || vars.Ammoz[a]?.Ammo.AmmoType !== TAmmoType.amSwitch),
  )

// uGearsUtils.pas:1604 ammo/utility probability sums
function probabilitySums(): { aTot: number; uTot: number } {
  let aTot = 0
  let uTot = 0
  for (let a = 0; a <= HighAmmo; a++) {
    if (isUtility(a)) uTot += prob(a)
    else aTot += prob(a)
  }
  return { aTot, uTot }
}

const noCrate = (): boolean =>
  vars.PlacingHogs ||
  vars.PlacingKings ||
  vars.cCaseFactor === 0 ||
  CountGears(TGearType.gtCase) >= vars.cMaxCaseDrops ||
  GetRandom(vars.cCaseFactor) !== 0

// uGearsUtils.pas:1604 ammo/utility crate; content stays amNothing until pickup (doStepAddAmmo)
function addContentCase(tot: number, pos: number, caption: TEventId): TGear | null {
  if (tot <= 0) return null
  const g = AddGear(0, 0, TGearType.gtCase, 0, _0, _0, 0)
  GetRandom(tot)
  g.Pos = pos
  g.AmmoType = TAmmoType.amNothing
  emit({ type: "caption", text: GetEventString(caption) }) // after GetRandom(tot): synced RNG order
  return g
}

// uGearsUtils.pas:1604
export function SpawnBoxOfSmth(): TGear | null {
  if (noCrate()) return null
  vars.FollowGear = null
  const { aTot, uTot } = probabilitySums()
  let t = 0
  let a = aTot
  let h = 1
  if (aTot + uTot !== 0) {
    if ((landState.GameFlags & gfInvulnerable) === 0) {
      h = vars.cHealthCaseProb * 100
      t = GetRandom(10_000)
      a = Math.trunc(((10_000 - h) * aTot) / (aTot + uTot))
    } else {
      t = GetRandom(aTot + uTot)
      h = 0
    }
  }
  if (t < h) {
    const g = AddGear(0, 0, TGearType.gtCase, 0, _0, _0, 0)
    g.RenderHealth = true
    g.Health = vars.cHealthCaseAmount
    g.Pos = posCaseHealth
    g.Radius = cCaseHealthRadius
    emit({ type: "caption", text: GetEventString(TEventId.eidNewHealthPack) })
    vars.FollowGear = g
  } else if (t < a + h) vars.FollowGear = addContentCase(aTot, posCaseAmmo, TEventId.eidNewAmmoPack)
  else vars.FollowGear = addContentCase(uTot, posCaseUtility, TEventId.eidNewUtilityPack)
  if (vars.FollowGear === null) return null
  vars.FollowGear = FindPlace(vars.FollowGear, true, 0, landState.LAND_WIDTH)
  if (vars.FollowGear === null) return null
  PlayBoxSpawnTaunt(vars.FollowGear)
  return vars.FollowGear
}

const ThisOneIsMineDistance = 130

// uGearsUtils.pas:1689 voice of the hog closest to the crate on the X axis (unsynced random)
function PlayBoxSpawnTaunt(Gear: TGear): void {
  let minD = landState.LAND_WIDTH + ThisOneIsMineDistance + 1
  let closest: TGear | null = null
  for (let g = vars.GearsList; g !== null; g = g.NextGear) {
    if (g.Kind !== TGearType.gtHedgehog) continue
    const d = hwRound(hwAbs(hwSub(g.X, Gear.X)))
    if (d < minD) {
      minD = d
      closest = g
    }
  }
  const vp = vars.CurrentTeam?.voicepack
  if (closest?.Hedgehog && minD <= ThisOneIsMineDistance && visualRandom(3) > 0)
    AddVoice(TSound.sndThisOneIsMine, closest.Hedgehog.Team.voicepack)
  else AddVoice(TSound.sndReinforce, vp)
}

// uGearsHedgehog.pas:746 (every local game hog is local: caption always shown)
export function AddPickup(HH: THedgehog, ammo: TAmmoType, cnt: number, crate: TGear): void {
  if (cnt === 0) {
    AddAmmo(HH, ammo)
  } else {
    AddAmmo(HH, ammo, cnt)
  }
  const n = cnt === 0 ? (vars.Ammoz[ammo]?.NumberInCase ?? 0) : cnt
  let s = i18n("Empty crate")
  if (ammo !== TAmmoType.amNothing && n !== 0)
    s = `${ammoName(ammo)} (+${n >= AMMO_INFINITE ? "∞" : n})`
  emit({ type: "caption", text: s })
  if (ammo !== TAmmoType.amNothing && n !== 0) {
    const vga = AddVisualGear(hwRound(crate.X), hwRound(crate.Y), TVisualGearType.vgtAmmo)
    if (vga) vga.Frame = ammo
  }
}

// uGearsHedgehog.pas:820 empty content: roll the generic fallers, then the delayed pick gear
function pickUpRandom(Gear: TGear): void {
  AddRandomness(vars.GameTicks)
  const s = landState
  for (let gi = vars.GearsList; gi !== null; gi = gi.NextGear) {
    if (gi.Kind !== TGearType.gtGenericFaller || gi.Tag !== 1) continue
    gi.Active = true
    gi.State |= gsttmpFlag
    gi.X = int2hwFloat(GetRandom(s.rightX - s.leftX) + s.leftX)
    gi.Y = int2hwFloat(GetRandom(s.LAND_HEIGHT - s.topY) + s.topY)
    gi.dX = hwSub(_90, hwMul(GetRandomf(), _360))
    gi.dY = hwSub(_90, hwMul(GetRandomf(), _360))
  }
  const timer = GetRandom(125) + 25
  const ag = AddGear(
    hwRound(Gear.X),
    hwRound(Gear.Y),
    TGearType.gtAddAmmo,
    gstInvisible,
    _0,
    _0,
    timer,
  )
  ag.Pos = Gear.Pos
  ag.Power = Gear.Power
}

// uGearsHedgehog.pas:839
function pickUpHealth(hh: THedgehog, Gear: TGear): void {
  PlaySound(TSound.sndShotgunReload)
  const healthBoost = IncHogHealth(hh, Gear.Health)
  hh.Effects[THogEffect.hePoisoned] = 0
  RecountTeamHealth(hh.Team)
  HHHeal(hh, healthBoost, true)
}

// uGearsHedgehog.pas:786
export function PickUp(HH: TGear, Gear: TGear): void {
  if ((Gear.State & gstFrozen) !== 0 || (Gear.Message & gmDestroy) !== 0) return
  Gear.Message = gmDestroy
  const hh = HH.Hedgehog as THedgehog
  const x = hwRound(Gear.X)
  const y = hwRound(Gear.Y)
  const poison = (Gear.Pos & posCasePoison) !== 0
  if ((Gear.Pos & posCaseExplode) !== 0)
    doMakeExplosion(x, y, 25, hh, EXPLAutoSound + (poison ? EXPLPoisoned : 0))
  else if (poison) doMakeExplosion(x, y, 25, hh, EXPLAutoSound + EXPLPoisoned + EXPLNoDamage)
  else if (Gear.Pos === posCaseUtility || Gear.Pos === posCaseAmmo) {
    PlaySound(TSound.sndShotgunReload)
    if (Gear.AmmoType === TAmmoType.amNothing) {
      pickUpRandom(Gear)
    } else {
      AddPickup(hh, Gear.AmmoType, Gear.Power, Gear)
    }
  } else if (Gear.Pos === posCaseHealth) pickUpHealth(hh, Gear)
}

// uGearsHandlersMess.pas:6794 fold all gear positions into the checksum, then roll the content
export function doStepAddAmmo(Gear: TGear): void {
  if (Gear.Timer > 0) {
    Gear.Timer--
    return
  }
  vars.CheckSum = (vars.CheckSum ^ vars.GameTicks) >>> 0
  for (let gi = vars.GearsList; gi !== null; gi = gi.NextGear) {
    vars.CheckSum =
      (vars.CheckSum ^
        gi.X.Round ^
        gi.X.Frac ^
        gi.dX.Round ^
        gi.dX.Frac ^
        gi.Y.Round ^
        gi.Y.Frac ^
        gi.dY.Round ^
        gi.dY.Frac) >>>
      0
    AddRandomness(vars.CheckSum)
    if (gi.Kind === TGearType.gtGenericFaller && gi.Tag === 1) gi.State &= ~gsttmpFlag
  }
  const hh = Gear.Hedgehog as THedgehog
  const a = Gear.Pos === posCaseUtility ? GetUtility(hh) : GetAmmo()
  AddPickup(hh, a, Gear.Power, Gear)
  DeleteGear(Gear)
}

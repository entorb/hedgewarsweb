// Port of uAmmos.pas: ammo stores per hog (THHAmmo = [slot][index] of TAmmo), selection, usage.
import { tr } from "../data/locale.ts"
import type { TAmmo } from "./ammoz.ts"
import {
  AMMO_FINITE_MAX,
  AMMO_INFINITE,
  aihAmmosChanged,
  ammoprop_DontHold,
  ammoprop_NeedTarget,
  ammoprop_NotBorder,
  cMaxAngle,
  cMaxHHIndex,
  cMaxHHs,
  cMaxSlotAmmoIndex,
  cMaxSlotIndex,
  gfInvulnerable,
  gfKing,
  gfLaserSight,
  gfLowGravity,
  gfPlaceHog,
  gfVampiric,
  gstChooseTarget,
  gstHHDriven,
  NoPointX,
  probabilityLevels,
} from "./consts.ts"
import { emit } from "./events.ts"
import type { THedgehog } from "./gears/gear.ts"
import { landState } from "./land/land.ts"
import { TAmmoStrId, TAmmoType } from "./types.ts"
import { vars } from "./variables.ts"

export type THHAmmo = TAmmo[][]

const ammoTypes = Object.values(TAmmoType).filter((v): v is TAmmoType => typeof v === "number")
const HighAmmo = Math.max(...ammoTypes) // High(TAmmoType)

const state = {
  StoreCnt: 0,
  StoresList: [] as THHAmmo[],
  ammoLoadout: "",
  ammoProbability: "",
  ammoDelay: "",
  ammoReinforcement: "",
  InitialCountsLocal: [] as number[][],
  InitialAmmoCounts: [] as number[],
}

// Locale/<lang>.txt name; without a loaded locale (tests) from the enum ("sidClusterBomb" → "Cluster Bomb")
export const ammoName = (a: TAmmoType): string =>
  tr(0, vars.Ammoz[a]?.NameId ?? 0) ||
  (TAmmoStrId[vars.Ammoz[a]?.NameId ?? 0]?.slice(3).replace(/([a-z])([A-Z])/gu, "$1 $2") ?? "")

// FillChar(TAmmo, 0)
const emptyAmmo = (): TAmmo => ({
  Propz: 0,
  Count: 0,
  NumPerTurn: 0,
  Timer: 0,
  Pos: 0,
  AmmoType: TAmmoType.amNothing,
  AttackVoice: 0,
  Bounciness: 0,
})
const newStore = (): THHAmmo =>
  Array.from({ length: cMaxSlotIndex + 1 }, () =>
    Array.from({ length: cMaxSlotAmmoIndex + 1 }, emptyAmmo),
  )
const ammoz = (a: TAmmoType) => vars.Ammoz[a] as (typeof vars.Ammoz)[number]
const at = (Ammo: THHAmmo, slot: number, i: number): TAmmo => (Ammo[slot] as TAmmo[])[i] as TAmmo

// uAmmos.pas:540 initModule
export function initAmmos(): void {
  const zeros = "0".repeat(HighAmmo)
  Object.assign(state, {
    StoreCnt: 0,
    StoresList: [],
    ammoLoadout: zeros,
    ammoProbability: zeros,
    ammoDelay: zeros,
    ammoReinforcement: zeros,
    InitialCountsLocal: [],
    InitialAmmoCounts: [],
  })
  vars.CurMinAngle = 0
  vars.CurMaxAngle = cMaxAngle
}

// uAmmos.pas:486-505 (engine commands eammloadt / eammprob / eammdelay / eammreinf)
export function SetAmmoLoadout(s: string): void {
  state.ammoLoadout = s
}
export function SetAmmoProbability(s: string): void {
  state.ammoProbability = s
}
export function SetAmmoDelay(s: string): void {
  state.ammoDelay = s
}
export function SetAmmoReinforcement(s: string): void {
  state.ammoReinforcement = s
}

// uAmmos.pas:60 (Pascal overwrites the whole store with zeroed records first)
function FillAmmoStore(Ammo: THHAmmo, newAmmo: TAmmo[]): void {
  const mi = new Array<number>(cMaxSlotIndex + 1).fill(0)
  for (const row of Ammo) for (let i = 0; i < row.length; i++) row[i] = emptyAmmo()
  for (let a = 0; a <= HighAmmo; a++) {
    const n = newAmmo[a] as TAmmo
    if (n.Count > 0) {
      const slot = ammoz(a).Slot
      const idx = mi[slot] as number
      if (idx > cMaxSlotAmmoIndex) throw new Error("Ammo slot overflow")
      ;(Ammo[slot] as TAmmo[])[idx] = { ...n } // NOSONAR
      mi[slot] = idx + 1
    }
  }
}

const digit = (s: string, a: number): number => s.charCodeAt(a - 1) - 48 // NOSONAR
const placeOrKing = (): boolean =>
  (landState.GameFlags & gfPlaceHog) !== 0 || (landState.GameFlags & gfKing) !== 0

function disabledByScheme(a: TAmmoType): boolean {
  const gf = landState.GameFlags
  return (
    (a === TAmmoType.amLowGravity && (gf & gfLowGravity) !== 0) ||
    (a === TAmmoType.amInvulnerable && (gf & gfInvulnerable) !== 0) ||
    (a === TAmmoType.amLaserSight && (gf & gfLaserSight) !== 0) ||
    (a === TAmmoType.amVampiric && (gf & gfVampiric) !== 0) ||
    (a === TAmmoType.amExtraTime && vars.cHedgehogTurnTime >= 1_000_000) ||
    a === TAmmoType.amCreeper
  )
}

// uAmmos.pas:80 per-type count of the new store (also updates Ammoz probability/delay/reinforcement)
function storeCount(a: TAmmoType): { count: number; initial: number } {
  if (a === TAmmoType.amNothing) return { count: AMMO_INFINITE, initial: AMMO_INFINITE }
  const z = ammoz(a)
  z.Probability = probabilityLevels[digit(state.ammoProbability, a)] as number
  z.SkipTurns = digit(state.ammoDelay, a)
  z.NumberInCase = digit(state.ammoReinforcement, a)
  let cnt = digit(state.ammoLoadout, a)
  if (cnt === 9) {
    cnt = AMMO_INFINITE
    z.Probability = 0
  }
  if (z.NumberInCase === 0) z.Probability = 0
  if (disabledByScheme(a)) {
    cnt = 0
    z.Probability = 0
  }
  let count = cnt
  if (placeOrKing() && a !== TAmmoType.amTeleport && a !== TAmmoType.amSkip && z.SkipTurns < 10_000)
    z.SkipTurns += 10_000
  if (placeOrKing() && a === TAmmoType.amTeleport) count = AMMO_INFINITE
  return { count, initial: placeOrKing() && a === TAmmoType.amTeleport ? cnt : count }
}

// uAmmos.pas:80
export function AddAmmoStore(): void {
  for (const s of [
    state.ammoLoadout,
    state.ammoProbability,
    state.ammoDelay,
    state.ammoReinforcement,
  ]) {
    if (s.length !== HighAmmo) throw new Error("Incomplete or missing ammo scheme set")
  }
  if (state.StoreCnt >= cMaxHHs) throw new Error("Ammo stores overflow")
  state.StoreCnt++
  const store = newStore()
  state.StoresList[state.StoreCnt - 1] = store
  const local: number[] = []
  const newAmmos: TAmmo[] = []
  for (let a = 0; a <= HighAmmo; a++) {
    const { count, initial } = storeCount(a)
    local[a] = initial
    state.InitialAmmoCounts[a] = initial
    newAmmos[a] = { ...ammoz(a).Ammo, Count: count }
  }
  state.InitialCountsLocal[state.StoreCnt - 1] = local
  FillAmmoStore(store, newAmmos)
}

export const getStoreCnt = (): number => state.StoreCnt

// uAmmos.pas:166
export function GetAmmoByNum(num: number): THHAmmo {
  const s = state.StoresList[num]
  if (num >= state.StoreCnt || !s) throw new Error("Invalid ammo store number")
  return s
}

// uAmmos.pas:179
export function GetAmmoEntry(Hedgehog: THedgehog, am: TAmmoType): TAmmo {
  const Ammo = Hedgehog.Ammo as THHAmmo
  const slot = ammoz(am).Slot
  let ammoidx = 0
  while (ammoidx < cMaxSlotAmmoIndex && at(Ammo, slot, ammoidx).AmmoType !== am) ammoidx++
  const e = at(Ammo, slot, ammoidx)
  return e.AmmoType === am ? e : GetAmmoEntry(Hedgehog, TAmmoType.amNothing)
}

// uAmmos.pas:174
export function GetCurAmmoEntry(Hedgehog: THedgehog): TAmmo {
  return GetAmmoEntry(Hedgehog, Hedgehog.CurAmmoType)
}

// uAmmos.pas:194
export function AssignStores(): void {
  for (let t = 0; t < vars.TeamsCount; t++) {
    const team = vars.TeamsArray[t]
    if (!team) continue
    for (let i = 0; i <= cMaxHHIndex; i++) {
      const hh = team.Hedgehogs[i]
      if (!hh?.Gear) continue
      hh.Ammo = GetAmmoByNum(hh.AmmoStore)
      const place =
        (landState.GameFlags & gfPlaceHog) !== 0 ||
        ((landState.GameFlags & gfKing) !== 0 && hh.King)
      hh.CurAmmoType = place ? TAmmoType.amTeleport : TAmmoType.amNothing
    }
  }
}

// uAmmos.pas:213 / 229
export function AddAmmo(
  Hedgehog: THedgehog,
  ammo: TAmmoType,
  amt = ammoz(ammo).NumberInCase,
): void {
  const a = GetAmmoEntry(Hedgehog, ammo)
  let cnt = a.AmmoType === TAmmoType.amNothing ? 0 : a.Count
  if (cnt >= AMMO_INFINITE || amt >= AMMO_INFINITE) cnt = AMMO_INFINITE
  else cnt = Math.min(AMMO_FINITE_MAX, cnt + amt)
  SetAmmo(Hedgehog, ammo, cnt)
}

// uAmmos.pas:234
export function SetAmmo(Hedgehog: THedgehog, ammo: TAmmoType, cnt: number): void {
  if (ammo === TAmmoType.amNothing) return
  const hhammo = Hedgehog.Ammo as THHAmmo
  const ammos: TAmmo[] = []
  for (let a = 0; a <= HighAmmo; a++) ammos[a] = { ...ammoz(a).Ammo, Count: 0 }
  for (const row of hhammo) for (const e of row) if (e.Count > 0) ammos[e.AmmoType] = { ...e }
  ;(ammos[ammo] as TAmmo).Count = Math.min(cnt, AMMO_INFINITE) // NOSONAR
  FillAmmoStore(hhammo, ammos)
  const cur = GetCurAmmoEntry(Hedgehog)
  if (cur.Count === 0 || cur.AmmoType === TAmmoType.amNothing) {
    PackAmmo(hhammo, ammoz(cur.AmmoType).Slot)
    Hedgehog.CurAmmoType = TAmmoType.amNothing
  }
  if (Hedgehog.BotLevel !== 0 && Hedgehog.Gear) Hedgehog.Gear.AIHints |= aihAmmosChanged
}

// uAmmos.pas:273
export function PackAmmo(Ammo: THHAmmo, Slot: number): void {
  const row = Ammo[Slot] as TAmmo[]
  let b: boolean
  do {
    b = false
    let ami = 0
    while (!b && ami < cMaxSlotAmmoIndex) {
      if ((row[ami] as TAmmo).Count === 0 && (row[ami + 1] as TAmmo).Count > 0) b = true
      else ami++
    }
    if (b) {
      row[ami] = row[ami + 1] as TAmmo
      row[ami + 1] = { ...(row[ami] as TAmmo), Count: 0 }
    }
  } while (b)
}

// uAmmos.pas:295
export function OnUsedAmmo(Hedgehog: THedgehog): void {
  const cur = GetCurAmmoEntry(Hedgehog)
  Hedgehog.MultiShootAttacks = 0
  if (cur.Count === AMMO_INFINITE) return
  cur.Count--
  if (cur.Count === 0) {
    PackAmmo(Hedgehog.Ammo as THHAmmo, ammoz(cur.AmmoType).Slot)
    Hedgehog.CurAmmoType = TAmmoType.amNothing
  }
}

// uAmmos.pas:320
export function HHHasAmmo(Hedgehog: THedgehog, Ammo: TAmmoType): number {
  const slot = ammoz(Ammo).Slot
  for (let ami = 0; ami <= cMaxSlotAmmoIndex; ami++) {
    const e = at(Hedgehog.Ammo as THHAmmo, slot, ami)
    if (e.AmmoType === Ammo)
      return (Hedgehog.Team.Clan?.TurnNumber ?? 0) > ammoz(e.AmmoType).SkipTurns ? e.Count : 0
  }
  return 0
}

// uAmmos.pas:338
export function ApplyAngleBounds(Hedgehog: THedgehog, AmmoType: TAmmoType): void {
  const g = Hedgehog.Gear
  if (!g || AmmoType === TAmmoType.amNothing) return
  if (vars.CurAmmoGear?.AmmoType === TAmmoType.amRope) {
    vars.CurMaxAngle = ammoz(TAmmoType.amRope).maxAngle
    vars.CurMinAngle = ammoz(TAmmoType.amRope).minAngle
  } else {
    vars.CurMinAngle = ammoz(AmmoType).minAngle
    vars.CurMaxAngle = ammoz(AmmoType).maxAngle === 0 ? cMaxAngle : ammoz(AmmoType).maxAngle
  }
  if (g.Angle < vars.CurMinAngle) g.Angle = vars.CurMinAngle
  if (g.Angle > vars.CurMaxAngle) g.Angle = vars.CurMaxAngle
}

// SkipTurns - TurnNumber >= 0 (FPC evaluates in signed 64-bit)
const notYet = (e: TAmmo): boolean =>
  ammoz(e.AmmoType).SkipTurns - (vars.CurrentTeam?.Clan?.TurnNumber ?? 0) >= 0

// uAmmos.pas:370
function SwitchToFirstLegalAmmo(Hedgehog: THedgehog): void {
  const Ammo = Hedgehog.Ammo as THHAmmo
  Hedgehog.CurAmmoType = TAmmoType.amNothing
  let slot = 0
  let ammoidx = 0
  const illegal = (s: number, i: number): boolean =>
    at(Ammo, s, i).Count === 0 || notYet(at(Ammo, s, i))
  while (slot <= cMaxSlotIndex && illegal(slot, ammoidx)) {
    while (ammoidx <= cMaxSlotAmmoIndex && illegal(slot, ammoidx)) ammoidx++
    if (ammoidx > cMaxSlotAmmoIndex) {
      ammoidx = 0
      slot++
    }
  }
  if (slot > cMaxSlotIndex) throw new Error("Ammo slot index overflow")
  Hedgehog.CurAmmoType = at(Ammo, slot, ammoidx).AmmoType
}

// web addition: weapon a local hog starts its turn with: the current one if still usable, else the
// first usable in slot order (amSkip excluded so Fire never skips the turn by surprise)
const selectable = (e: TAmmo): boolean =>
  e.Count !== 0 && e.AmmoType !== TAmmoType.amNothing && !notYet(e)

export function TurnStartAmmo(Hedgehog: THedgehog): TAmmoType {
  const usable = (e: TAmmo): boolean => selectable(e) && e.AmmoType !== TAmmoType.amSkip
  const cur = GetCurAmmoEntry(Hedgehog)
  if (usable(cur)) return cur.AmmoType
  for (const row of Hedgehog.Ammo as THHAmmo) for (const e of row) if (usable(e)) return e.AmmoType
  return TAmmoType.amNothing
}

// web addition (gamepad LB/RB): previous/next selectable weapon in slot order, wrapping; from none
// (or an unusable one) next = first, previous = last
export function cycleWeapon(Hedgehog: THedgehog, step: 1 | -1): TAmmoType {
  const list = (Hedgehog.Ammo as THHAmmo).flat().filter(selectable)
  if (list.length === 0) return TAmmoType.amNothing
  const i = list.findIndex((e) => e.AmmoType === Hedgehog.CurAmmoType)
  if (i < 0) return (step > 0 ? list[0] : list.at(-1))?.AmmoType ?? TAmmoType.amNothing
  return list[(i + step + list.length) % list.length]?.AmmoType ?? TAmmoType.amNothing
}

// uAmmos.pas:398 (caption text is built by the view from the event)
export function ApplyAmmoChanges(Hedgehog: THedgehog): void {
  vars.TargetPoint.X = NoPointX
  const OldWeapon = GetCurAmmoEntry(Hedgehog)
  const g = Hedgehog.Gear
  if (g !== null && (g.State & gstHHDriven) === 0) Hedgehog.CurAmmoType = TAmmoType.amNothing
  else if (OldWeapon.Count === 0) SwitchToFirstLegalAmmo(Hedgehog)
  else if (OldWeapon.AmmoType === TAmmoType.amNothing) Hedgehog.CurAmmoType = TAmmoType.amNothing
  const CurWeapon = GetCurAmmoEntry(Hedgehog)
  if (CurWeapon.AmmoType !== OldWeapon.AmmoType) Hedgehog.Timer = 10
  ApplyAngleBounds(Hedgehog, CurWeapon.AmmoType)
  if (g !== null && (g.State & gstHHDriven) !== 0)
    emit({ type: "ammo", hog: Hedgehog, ammo: CurWeapon })
  if ((CurWeapon.Propz & ammoprop_NeedTarget) === 0) {
    if (g) g.State &= ~gstChooseTarget
    vars.isCursorVisible = false
  } else {
    if (g) g.State |= gstChooseTarget
    vars.isCursorVisible = true
  }
}

// uAmmos.pas:450
export function SwitchNotHeldAmmo(Hedgehog: THedgehog): void {
  const z = ammoz(Hedgehog.CurAmmoType)
  if (
    (z.Ammo.Propz & ammoprop_DontHold) !== 0 ||
    z.SkipTurns - (vars.CurrentTeam?.Clan?.TurnNumber ?? 0) >= 0
  )
    SwitchToFirstLegalAmmo(Hedgehog)
}

// uAmmos.pas:463
export function DisableSomeWeapons(): void {
  for (let i = 0; i < state.StoreCnt; i++) {
    const store = state.StoresList[i] as THHAmmo
    for (let slot = 0; slot <= cMaxSlotIndex; slot++) {
      for (const e of store[slot] as TAmmo[]) {
        if ((e.Propz & ammoprop_NotBorder) !== 0) {
          e.Count = 0
          ;(state.InitialCountsLocal[i] as number[])[e.AmmoType] = 0
        }
      }
      PackAmmo(store, slot)
    }
  }
  for (let t = 0; t <= HighAmmo; t++)
    if ((ammoz(t).Ammo.Propz & ammoprop_NotBorder) !== 0) ammoz(t).Probability = 0
}

// uAmmos.pas:507
export function ResetWeapons(): void {
  for (let t = 0; t < vars.TeamsCount; t++)
    for (const hh of vars.TeamsArray[t]?.Hedgehogs ?? []) hh.CurAmmoType = TAmmoType.amNothing
  for (let i = 0; i < state.StoreCnt; i++) {
    const newAmmos: TAmmo[] = []
    for (let a = 0; a <= HighAmmo; a++)
      newAmmos[a] = { ...ammoz(a).Ammo, Count: (state.InitialCountsLocal[i] as number[])[a] ?? 0 }
    FillAmmoStore(state.StoresList[i] as THHAmmo, newAmmos)
  }
  for (let a = 0; a <= HighAmmo; a++) if (ammoz(a).SkipTurns >= 10_000) ammoz(a).SkipTurns -= 10_000
}

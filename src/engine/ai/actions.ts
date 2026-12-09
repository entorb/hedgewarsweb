// Port of uAIActions.pas: the bot's action list and its replay as engine commands with timing.
// TActions is plain data: it crosses the worker boundary (ai.worker.ts) as a structured clone.
import { doPut, ParseCommand } from "../commands.ts"
import { gmLeft, gmRight, gstMoving } from "../consts.ts"
import { hwRound } from "../fixed.ts"
import type { TGear } from "../gears/gear.ts"
import { vars } from "../variables.ts"
import { FreeActionsList } from "./ai.ts"
import { AwareOfExplosion } from "./misc.ts"

export const MAXACTIONS = 96
export const aia_none = 0
export const aia_Left = 1
export const aia_Right = 2
export const aia_Timer = 3
export const aia_attack = 4
export const aia_Up = 5
export const aia_Down = 6
export const aia_Switch = 7

export const aia_Weapon = 0x80_00
export const aia_WaitXL = 0x80_01
export const aia_WaitXR = 0x80_02
export const aia_LookLeft = 0x80_03
export const aia_LookRight = 0x80_04
export const aia_AwareExpl = 0x80_05
export const aia_HJump = 0x80_06
export const aia_LJump = 0x80_07
export const aia_Skip = 0x80_08
export const aia_Wait = 0x80_09
export const aia_Put = 0x80_0a
export const aia_waitAngle = 0x80_0b
export const aia_waitAmmoXY = 0x80_0c

export const aim_push = 0x80_00
export const aim_release = 0x80_01
export const ai_specmask = 0x80_00

// uAIActions.pas:51
export interface TAction {
  Action: number
  X: number
  Y: number
  Param: number
  Time: number
}

export interface TActions {
  Count: number
  Pos: number
  ticks: number
  actions: TAction[]
  Score: number
  isWalkingToABetterPlace: boolean
}

export const newActions = (): TActions => ({
  Count: 0,
  Pos: 0,
  ticks: 0,
  actions: [],
  Score: 0,
  isWalkingToABetterPlace: false,
})

// Pascal record assignment (BestActions:= Actions)
export const copyActions = (a: TActions): TActions => ({
  ...a,
  actions: a.actions.map((x) => ({ ...x })),
})

const ActionIdToStr = ["", "left", "right", "timer", "attack", "up", "down", "switch"]

const hang = { PrevX: 0, timedelta: 0 }

// uAIActions.pas:117 (X, Y default 0 like most Pascal calls)
export function AddAction(
  Actions: TActions,
  Action: number,
  Param: number,
  TimeDelta: number,
  X = 0,
  Y = 0,
): void {
  if (Actions.Count >= MAXACTIONS) return
  const Time = Actions.Count > 0 ? TimeDelta : vars.GameTicks + TimeDelta
  Actions.actions[Actions.Count] = { Action, Param, X, Y, Time }
  Actions.Count++
}

// uAIActions.pas:133
function CheckHang(Me: TGear): void {
  if (hwRound(Me.X) !== hang.PrevX) {
    hang.PrevX = hwRound(Me.X)
    hang.timedelta = 0
  } else if (++hang.timedelta > 1700) {
    hang.timedelta = 0
    FreeActionsList()
  }
}

// result of one special action: "next" = advance to the next action, "wait" = retry next tick
type Step = "next" | "wait"

// uAIActions.pas:167 aia_WaitXL / aia_WaitXR (dir -1 = walking left)
function waitX(a: TAction, Me: TGear, dir: number): Step {
  const x = hwRound(Me.X)
  if (x === a.Param) {
    a.Action = dir < 0 ? aia_LookLeft : aia_LookRight
    a.Time = vars.GameTicks
  } else if ((x - a.Param) * dir > 0) FreeActionsList()
  else CheckHang(Me)
  return "wait"
}

// uAIActions.pas:197 aia_LookLeft / aia_LookRight
function look(Me: TGear, left: boolean): Step {
  if ((Me.State & gstMoving) !== 0) return "wait"
  const dir = left ? "left" : "right"
  if (Me.dX.isNegative !== left) {
    if ((Me.Message & (left ? gmLeft : gmRight)) === 0) ParseCommand(`+${dir}`)
    return "wait"
  }
  ParseCommand(`-${dir}`)
  return "next"
}

const cmd = (s: string): Step => {
  ParseCommand(s)
  return "next"
}

const special: Record<number, (a: TAction, Me: TGear) => Step> = {
  [aia_Weapon]: (a) => cmd(`/setweap ${String.fromCodePoint(a.Param)}`), // uAmmos.SetWeapon
  [aia_WaitXL]: (a, Me) => waitX(a, Me, -1),
  [aia_WaitXR]: (a, Me) => waitX(a, Me, 1),
  [aia_LookLeft]: (_a, Me) => look(Me, true),
  [aia_LookRight]: (_a, Me) => look(Me, false),
  [aia_AwareExpl]: (a) => {
    AwareOfExplosion(a.X, a.Y, a.Param)
    return "next"
  },
  [aia_HJump]: () => cmd("hjump"),
  [aia_LJump]: () => cmd("ljump"),
  [aia_Skip]: () => cmd("skip"),
  [aia_Put]: (a) => {
    doPut(a.X, a.Y)
    return "next"
  },
  [aia_waitAngle]: (a, Me) => (Me.Angle === Math.abs(a.Param) ? "next" : "wait"),
  [aia_waitAmmoXY]: (a) => {
    const g = vars.CurAmmoGear
    return g && (hwRound(g.X) !== a.X || hwRound(g.Y) !== a.Y) ? "wait" : "next"
  },
}

// uAIActions.pas:243 plain key action: "+left", "-attack", "timer 3"
function keyCommand(a: TAction): string {
  const s = ActionIdToStr[a.Action] ?? ""
  if (a.Param === aim_push) return `+${s}`
  if (a.Param === aim_release) return `-${s}`
  return a.Param === 0 ? s : `${s} ${a.Param}`
}

// uAIActions.pas:154
export function ProcessAction(Actions: TActions, Me: TGear): void {
  while (true) {
    if (Actions.Pos >= Actions.Count) return
    const a = Actions.actions[Actions.Pos] as TAction
    if (a.Time > vars.GameTicks) return
    if ((a.Action & ai_specmask) === 0) {
      ParseCommand(keyCommand(a))
    } else if ((special[a.Action]?.(a, Me) ?? "next") === "wait") {
      return // aia_Wait has no case in Pascal: it only delays
    }
    // FreeActionsList (CheckHang, failed waitX) empties the list: Pascal then stops at Pos >= Count
    Actions.Pos++
    const next = Actions.actions[Actions.Pos]
    if (next && Actions.Pos < Actions.Count) next.Time += vars.GameTicks
  }
}

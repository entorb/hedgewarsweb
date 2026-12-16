// Port of uAI.pas: bot turn driver. Pascal thinks in an SDL thread on live state; here a pluggable
// Thinker runs BeginThink either in-process (default, vitest) or in ai.worker.ts on a snapshot.
// Only the commands ProcessAction emits enter the game: the AI never calls GetRandom.
import { HHHasAmmo } from "../ammos.ts"
import { StopMessages } from "../commands.ts"
import {
  aihAmmosChanged,
  ammoprop_AttackingPut,
  ammoprop_NeedTarget,
  ammoprop_NoCrosshair,
  ammoprop_NoMoveAfter,
  ammoprop_OscAim,
  ammoprop_Timerable,
  ammoprop_Track,
  cHHRadius,
  gfInfAttack,
  gmLeft,
  gstAttacked,
  gstAttacking,
  gstHHDriven,
  gstHHJumping,
  gstHHThinking,
  gstMoving,
} from "../consts.ts"
import { hwEq, hwFloat2Float, hwRound } from "../fixed.ts"
import { _1_5 } from "../fixedConsts.ts"
import { TGear, type TTeam } from "../gears/gear.ts"
import { CanUseTardis } from "../gears/handlers/tardis.ts"
import { landState } from "../land/land.ts"
import { TAmmoType, TGearType, THogEffect } from "../types.ts"
import { vars } from "../variables.ts"
import {
  AddAction,
  aia_AwareExpl,
  aia_attack,
  aia_Down,
  aia_HJump,
  aia_LJump,
  aia_LookLeft,
  aia_LookRight,
  aia_Put,
  aia_Skip,
  aia_Switch,
  aia_Timer,
  aia_Up,
  aia_WaitXL,
  aia_WaitXR,
  aia_Weapon,
  aia_waitAmmoXY,
  aia_waitAngle,
  aim_push,
  aim_release,
  copyActions,
  MAXACTIONS,
  newActions,
  ProcessAction,
  type TAction,
  type TActions,
} from "./actions.ts"
import {
  AmmoTests,
  aiTests,
  amtest_MultipleAttacks,
  amtest_NoTarget,
  amtest_Rare,
  newAttackParams,
  type TAttackParams,
} from "./ammoTests.ts"
import {
  addMark,
  checkMark,
  clearAllMarks,
  markHJumped,
  markLJumped,
  markWalkedHere,
} from "./landMarks.ts"
import {
  aiMisc,
  BadTurn,
  FillBonuses,
  FillTargets,
  HHGo,
  RatePlace,
  random,
  type TGoInfo,
  TJumpType,
  type TTarget,
} from "./misc.ts"

const cMaxAIThinkTime = 9000 // uVariables.pas:2907
const cStopThinkTime = 40 // uAI.pas:565
// ms a worker may think: ProcessBot stops the think after cMaxAIThinkTime or near the turn end
export const thinkBudget = (): number =>
  Math.max(0, Math.min(cMaxAIThinkTime, vars.TurnTimeLeft - cStopThinkTime) - 100)
const LowLongInt = -2_147_483_648

// what a think run hands back; delay = Pascal's SDL_Delay at the end of Think (ms = ticks)
export interface ThinkResult {
  actions: TActions
  delay: number
}

// runs BeginThink for Me somewhere and calls done once (null: no targets, the hog stays stuck)
export interface Thinker {
  start(Me: TGear, done: (r: ThinkResult | null) => void): void
  stop(): void
}

const newBest = (): TActions => ({ ...newActions(), Score: LowLongInt })

export const aiState = {
  BestActions: newBest(),
  CanUseAmmo: [] as boolean[],
  StopThinking: false,
  StartTicks: 0,
  // main thread only: think run in flight / finished but still "delayed"
  thinkingGear: null as TGear | null,
  pending: null as ThinkResult | null,
  releaseTick: 0,
  generation: 0,
}

// worker think budget (Pascal: the main thread sets StopThinking while the thread runs)
let deadlineReached: (() => boolean) | null = null
function stopped(): boolean {
  if (!aiState.StopThinking && deadlineReached?.()) aiState.StopThinking = true
  return aiState.StopThinking
}

export const syncThinker: Thinker = {
  start: (Me, done) => done(BeginThink(Me)),
  stop: () => undefined,
}
let thinker: Thinker = syncThinker
export function setThinker(t: Thinker): void {
  thinker = t
}

const endThinking = (): void => {
  if (aiState.thinkingGear) aiState.thinkingGear.State &= ~gstHHThinking
  aiState.thinkingGear = null
  aiState.pending = null
}

// uAI.pas:43 (Pascal waits for the think thread here; ours is cancelled)
export function FreeActionsList(): void {
  aiState.StopThinking = true
  if (aiState.thinkingGear) {
    aiState.generation++
    thinker.stop()
    endThinking()
  }
  const cur = vars.CurrentHedgehog
  if (cur?.Gear && cur.BotLevel !== 0) StopMessages(cur.Gear.Message)
  aiState.BestActions.Count = 0
  aiState.BestActions.Pos = 0
}

const hasAmmo = (Me: TGear, a: TAmmoType): boolean =>
  HHHasAmmo(Me.Hedgehog as NonNullable<TGear["Hedgehog"]>, a) > 0

const useNow = (B: TActions, a: TAmmoType): void => {
  AddAction(B, aia_Weapon, a, 80)
  AddAction(B, aia_attack, aim_push, 10)
  AddAction(B, aia_attack, aim_release, 10)
}

// uAI.pas:144 if not between shots, activate invulnerability/extra damage/vampirism if available
function addBoosts(B: TActions, Me: TGear): void {
  if ((vars.CurrentHedgehog?.MultiShootAttacks ?? 0) !== 0) return
  const hh = Me.Hedgehog as NonNullable<TGear["Hedgehog"]>
  if (hasAmmo(Me, TAmmoType.amInvulnerable) && hh.Effects[THogEffect.heInvulnerable] === 0)
    useNow(B, TAmmoType.amInvulnerable)
  if (hasAmmo(Me, TAmmoType.amExtraDamage) && !hwEq(vars.cDamageModifier, _1_5))
    useNow(B, TAmmoType.amExtraDamage)
  if (hasAmmo(Me, TAmmoType.amVampiric) && !vars.cVampiric) useNow(B, TAmmoType.amVampiric)
}

const propzOf = (a: TAmmoType): number => vars.Ammoz[a]?.Ammo.Propz ?? 0

// uAI.pas:183 turn the crosshair to ap.Angle
function addAim(B: TActions, Me: TGear, ap: TAttackParams): void {
  const dAngle = Me.Angle - Math.abs(ap.Angle)
  if (dAngle > 0) {
    AddAction(B, aia_Up, aim_push, 300 + random(250))
    AddAction(B, aia_Up, aim_release, dAngle)
  } else if (dAngle < 0) {
    AddAction(B, aia_Down, aim_push, 300 + random(250))
    AddAction(B, aia_Down, aim_release, -dAngle)
  }
}

// uAI.pas:198 fire: oscillating aim (ammoprop_OscAim) or hold attack for ap.Power ticks
function addFire(B: TActions, a: TAmmoType, ap: TAttackParams): void {
  const propz = propzOf(a)
  if ((propz & ammoprop_OscAim) !== 0) {
    AddAction(B, aia_attack, aim_push, 350 + random(200))
    AddAction(B, aia_attack, aim_release, 1)
    if (Math.abs(ap.Angle) > 32) {
      AddAction(B, aia_Down, aim_push, 100 + random(150))
      AddAction(B, aia_Down, aim_release, 32)
    }
    AddAction(B, aia_waitAngle, ap.Angle, 250)
    AddAction(B, aia_attack, aim_push, 1)
    AddAction(B, aia_attack, aim_release, 1)
  } else if ((propz & ammoprop_AttackingPut) === 0) {
    const n = ((AmmoTests[a]?.flags ?? 0) & amtest_MultipleAttacks) === 0 ? 1 : ap.AttacksNum
    AddAction(B, aia_attack, aim_push, 650 + random(300))
    for (let t = 2; t <= n; t++) {
      AddAction(B, aia_attack, aim_push, 150)
      AddAction(B, aia_attack, aim_release, ap.Power)
    }
    AddAction(B, aia_attack, aim_release, ap.Power)
  }
}

// uAI.pas:168 the attack itself: select, target, face, timer, aim, fire, track, remember blast
function addAttack(B: TActions, Me: TGear, a: TAmmoType, ap: TAttackParams): void {
  const propz = propzOf(a)
  AddAction(B, aia_Weapon, a, 300 + random(400))
  if ((propz & ammoprop_NeedTarget) !== 0) AddAction(B, aia_Put, 0, 8, ap.AttackPutX, ap.AttackPutY)
  if (ap.Angle > 0) AddAction(B, aia_LookRight, 0, 200)
  else if (ap.Angle < 0) AddAction(B, aia_LookLeft, 0, 200)
  if ((propz & ammoprop_Timerable) !== 0) AddAction(B, aia_Timer, Math.trunc(ap.Time / 1000), 400)
  if ((propz & ammoprop_NoCrosshair) === 0) addAim(B, Me, ap)
  addFire(B, a, ap)
  if ((propz & ammoprop_Track) !== 0) {
    AddAction(B, aia_waitAmmoXY, 0, 12, ap.ExplX, ap.ExplY)
    AddAction(B, aia_attack, aim_push, 1)
    AddAction(B, aia_attack, aim_release, 7)
  }
  if (ap.ExplR > 0) AddAction(B, aia_AwareExpl, ap.ExplR, 10, ap.ExplX, ap.ExplY)
}

const canTest = (a: TAmmoType, i: number, rareChecks: boolean): boolean => {
  const flags = AmmoTests[a]?.flags ?? 0
  return (
    aiState.CanUseAmmo[a] === true &&
    (!rareChecks || (flags & amtest_Rare) === 0) &&
    (i === 0 || (flags & amtest_NoTarget) === 0)
  )
}

interface TestCtx {
  Actions: TActions
  Me: TGear
  BotLevel: number
  useThisActions: boolean
}

// uAI.pas:126 run one ammo test and keep it if it beats BestActions
function tryAmmo(c: TestCtx, a: TAmmoType, targ: TTarget): void {
  const ap = newAttackParams()
  const Score = (AmmoTests[a] as NonNullable<(typeof AmmoTests)[TAmmoType]>).proc(
    c.Me,
    targ,
    c.BotLevel,
    ap,
  )
  const total = c.Actions.Score + Score
  const B = aiState.BestActions
  if (!(Score > BadTurn && total > B.Score)) return
  if (!(B.Score < 0 || total > B.Score + ((c.BotLevel - 1) & 0xff) * 2048)) return
  if (c.useThisActions) B.Count = c.Actions.Count
  else {
    aiState.BestActions = copyActions(c.Actions)
    aiState.BestActions.isWalkingToABetterPlace = false
    c.useThisActions = true
  }
  const Best = aiState.BestActions
  Best.Score = total
  addBoosts(Best, c.Me)
  addAttack(Best, c.Me, a, ap)
}

const HighAmmo = TAmmoType.amMinigun

// uAI.pas:100
function TestAmmos(Actions: TActions, Me: TGear, rareChecks: boolean): void {
  const hh = Me.Hedgehog as NonNullable<TGear["Hedgehog"]>
  const c: TestCtx = { Actions, Me, BotLevel: hh.BotLevel, useThisActions: false }
  aiTests.windSpeed = hwFloat2Float(vars.cWindSpeed)
  Me.AIHints &= ~aihAmmosChanged
  const T = aiMisc.Targets
  for (let i = 0; i < T.Count; i++) {
    const targ = T.ar[i] as TTarget
    if (targ.Score < 0 || stopped()) continue
    const aa = hh.CurAmmoType
    let a = aa
    do {
      if (canTest(a, i, rareChecks)) tryAmmo(c, a, targ)
      a = a === HighAmmo ? TAmmoType.amNothing : ((a + 1) as TAmmoType)
    } while (!(a === aa || (vars.CurrentHedgehog?.MultiShootAttacks ?? 0) > 0 || stopped()))
  }
}

// uAI.pas:41 branch stack of Walk: action list + hog copy at each fork
const cBranchStackSize = 12
interface TStackEntry {
  MadeActions: TActions
  Hedgehog: TGear
}
const Stack = { Count: 0, States: [] as TStackEntry[] }

// uAI.pas:51
function Push(Actions: TActions, Me: TGear, Dir: number): boolean {
  const bRes = Stack.Count < cBranchStackSize && Actions.Count < MAXACTIONS - 5
  if (bRes) {
    const Hedgehog = cloneGear(Me)
    Hedgehog.Message = Dir
    Stack.States[Stack.Count++] = { MadeActions: copyActions(Actions), Hedgehog }
  }
  return bRes
}

// uAI.pas:66 (the popped entry is never read again: no copy)
function Pop(Actions: TActions, Me: TGear): void {
  const e = Stack.States[--Stack.Count] as TStackEntry
  Object.assign(Actions, e.MadeActions)
  Object.assign(Me, e.Hedgehog)
}

const topActions = (): TActions => (Stack.States[Stack.Count - 1] as TStackEntry).MadeActions

// Walk locals shared by its helpers (Pascal procedure locals)
interface WalkCtx {
  Me: TGear
  Actions: TActions
  AltMe: TGear
  GoInfo: TGoInfo
  BotLevel: number
  isAfterAttack: boolean
  maxticks: number
  BestRate: number
  steps: number
}

// uAI.pas:305 out of time: a good move but little time left after it → use extra time first
function outOfTime(w: WalkCtx): void {
  const B = aiState.BestActions
  if (
    w.BotLevel < 5 &&
    !w.isAfterAttack &&
    B.Score > 0 &&
    vars.TurnTimeLeft < B.ticks + 5000 &&
    hasAmmo(w.Me, TAmmoType.amExtraTime)
  ) {
    B.Count = 0
    useNow(B, TAmmoType.amExtraTime)
  }
}

// uAI.pas:322 hjump support: check if we could go backwards and maybe ljump over a gap after it
function pushHJump(w: WalkCtx): void {
  const { Me, AltMe } = w
  addMark(hwRound(Me.X), hwRound(Me.Y), markHJumped)
  if (!Push(w.Actions, AltMe, Me.Message ^ 3)) return
  const MadeActions = topActions()
  AddAction(MadeActions, (Me.Message & gmLeft) === 0 ? aia_LookLeft : aia_LookRight, 0, 200)
  AddAction(MadeActions, aia_HJump, 0, 305 + random(50))
  AddAction(MadeActions, aia_HJump, 0, 350)
  // but first check walking forward
  Push(MadeActions, AltMe, Me.Message)
}

// uAI.pas:343 ljump support
function pushLJump(w: WalkCtx, CanGo: boolean): void {
  const { Me, AltMe, Actions } = w
  addMark(hwRound(Me.X), hwRound(Me.Y), markLJumped)
  // at final check where we go after jump walking backward
  if (Push(Actions, AltMe, Me.Message ^ 3)) {
    const MadeActions = topActions()
    AddAction(MadeActions, (Me.Message & gmLeft) === 0 ? aia_LookRight : aia_LookLeft, 0, 200)
    AddAction(MadeActions, aia_LJump, 0, 305 + random(50))
  }
  // push current position so we proceed from it after checking jump+forward walk opportunities
  if (CanGo) Push(Actions, Me, Me.Message)
  // first check where we go after jump walking forward
  if (Push(Actions, AltMe, Me.Message)) AddAction(topActions(), aia_LJump, 0, 305 + random(50))
}

const canJump = (w: WalkCtx, type: TJumpType, level: number, mark: number): boolean =>
  w.BotLevel < level &&
  w.GoInfo.JumpType === type &&
  !checkMark(hwRound(w.Me.X), hwRound(w.Me.Y), mark)

// uAI.pas:368 rate the new spot; false = worse than the best one, stop this branch
function ratePlace(w: WalkCtx): boolean {
  const Rate = RatePlace(w.Me)
  if (Rate > w.BestRate) {
    aiState.BestActions = copyActions(w.Actions)
    aiState.BestActions.isWalkingToABetterPlace = true
    w.BestRate = Rate
    w.isAfterAttack = true // we have better place, go there and do not use ammo
    return true
  }
  return Rate >= w.BestRate
}

// uAI.pas:379 every 4th px: test the ammo from here unless this spot was walked already
function testHere(w: WalkCtx, oldticks: number): boolean {
  const { Me } = w
  if (w.steps > 4 && checkMark(hwRound(Me.X), hwRound(Me.Y), markWalkedHere)) return false
  addMark(hwRound(Me.X), hwRound(Me.Y), markWalkedHere)
  TestAmmos(w.Actions, Me, w.Actions.ticks >>> 12 === oldticks >>> 12)
  return true
}

// uAI.pas:298 one HHGo step of the inner walk loop; false = break
function walkStep(w: WalkCtx): boolean {
  const { Me, Actions, GoInfo } = w
  const CanGo = HHGo(Me, w.AltMe, GoInfo)
  const oldticks = Actions.ticks
  Actions.ticks += GoInfo.Ticks
  if (Actions.ticks > w.maxticks || vars.TurnTimeLeft < aiState.BestActions.ticks + 5000) {
    outOfTime(w)
    return false
  }
  if (canJump(w, TJumpType.jmpHJump, 5, markHJumped)) pushHJump(w)
  if (canJump(w, TJumpType.jmpLJump, 3, markLJumped)) {
    pushLJump(w, CanGo)
    return false
  }
  // 'not CanGo' means we cannot go straight, possible jumps are checked above
  if (!CanGo) return false
  w.steps++
  ;(Actions.actions[Actions.Count - 1] as TAction).Param = hwRound(Me.X)
  if (!ratePlace(w)) return false
  if (!w.isAfterAttack && w.steps % 4 === 0 && !testHere(w, oldticks)) return false
  if (GoInfo.FallPix >= cHHRadius) Push(Actions, Me, Me.Message ^ 3) // aia_Left xor 3 = aia_Right
  return true
}

// uAI.pas:284 hog may walk: not stuck in a multishoot, no artillery mode, gravity on
const mayWalk = (Me: TGear): boolean => {
  const cur = vars.CurrentHedgehog as NonNullable<typeof vars.CurrentHedgehog>
  const propz = propzOf((Me.Hedgehog as NonNullable<TGear["Hedgehog"]>).CurAmmoType)
  return (
    (cur.MultiShootAttacks === 0 || (propz & ammoprop_NoMoveAfter) === 0) &&
    cur.Effects[THogEffect.heArtillery] === 0 &&
    vars.cGravityf !== 0
  )
}

// uAI.pas:246 test the ammo here, then walk both ways (branching at jumps and falls) to rate places
function Walk(Me: TGear, Actions: TActions): void {
  Actions.ticks = 0
  Stack.Count = 0
  clearAllMarks()
  const hh = Me.Hedgehog as NonNullable<TGear["Hedgehog"]>
  for (let a = TAmmoType.amNothing; a <= HighAmmo; a++)
    aiState.CanUseAmmo[a] = AmmoTests[a] !== undefined && HHHasAmmo(hh, a) > 0
  const isAfterAttack = (Me.State & gstAttacked) !== 0 && (landState.GameFlags & gfInfAttack) === 0
  const t = vars.TurnTimeLeft
  const maxticks = Math.max(0, isAfterAttack ? t - 500 : t - 5000 - 4000 * hh.BotLevel)
  if (!isAfterAttack) TestAmmos(Actions, Me, false)
  const BestRate = RatePlace(Me)
  const BaseRate = Math.max(BestRate, 0)
  // switch to 'skip' if we cannot move because of mouse cursor being shown
  if ((propzOf(hh.CurAmmoType) & ammoprop_NeedTarget) !== 0)
    AddAction(Actions, aia_Weapon, TAmmoType.amSkip, 100 + random(200))
  if (!mayWalk(Me)) return
  const w: WalkCtx = {
    Me,
    Actions,
    AltMe: new TGear(),
    GoInfo: { Ticks: 0, FallPix: 0, JumpType: TJumpType.jmpNone },
    BotLevel: hh.BotLevel,
    isAfterAttack,
    maxticks,
    BestRate,
    steps: 0,
  }
  walkSearch(w, BaseRate)
}

// uAI.pas:287 pop branches until none is left or a better place than the start was found
function walkSearch(w: WalkCtx, BaseRate: number): void {
  const { Me, Actions } = w
  const tmp = random(2) + 1
  Push(Actions, Me, tmp)
  Push(Actions, Me, tmp ^ 3)
  while (Stack.Count > 0 && !stopped()) {
    Pop(Actions, Me)
    AddAction(Actions, Me.Message, aim_push, 250)
    AddAction(Actions, (Me.Message & gmLeft) === 0 ? aia_WaitXR : aia_WaitXL, hwRound(Me.X), 0)
    w.steps = 0
    while (!stopped() && walkStep(w)) {
      // walk on
    }
    if (w.BestRate > BaseRate) return
  }
}

// Pascal record copy of a gear (WalkMe:= Gear^)
export const cloneGear = (g: TGear): TGear => Object.assign(new TGear(), g)

// uAI.pas:446 one Walk per hog reachable with the switcher
function walkSwitch(Me: TGear, team: TTeam, it: number, switchesNum: number): void {
  const Actions = newActions()
  const switchCount = Me.Hedgehog?.BotLevel === 5 ? 0 : HHHasAmmoSafe(Me, TAmmoType.amSwitch)
  if (switchesNum > 0) {
    if (vars.CurAmmoGear?.Kind !== TGearType.gtSwitcher) {
      // when AI has to use switcher, make it cost smth unless they have a lot of switches
      if (switchCount < 10) Actions.Score = (-27 + switchCount * 3) * 4000
      AddAction(Actions, aia_Weapon, TAmmoType.amSwitch, 300 + random(200))
      AddAction(Actions, aia_attack, aim_push, 300 + random(300))
      AddAction(Actions, aia_attack, aim_release, 1)
    }
    for (let i = 1; i <= switchesNum; i++) AddAction(Actions, aia_Switch, 0, 300 + random(200))
  }
  Walk(cloneGear(team.Hedgehogs[it]?.Gear as TGear), Actions)
}

const HHHasAmmoSafe = (Me: TGear, a: TAmmoType): number =>
  Me.Hedgehog ? HHHasAmmo(Me.Hedgehog, a) : 0

// uAI.pas:462 next hog of the team that can be switched to
function nextHog(team: TTeam, it: number, cur: number): number {
  let i = it
  do i = (i + 1) % team.HedgehogsNumber
  while (
    !(
      i === cur ||
      (team.Hedgehogs[i]?.Gear != null && team.Hedgehogs[i]?.Effects[THogEffect.heFrozen] === 0)
    )
  )
  return i
}

// uAI.pas:481 tardis brings the hog to a random place: perfect for a clueless AI
function canTardis(Me: TGear): boolean {
  return (
    ((landState.GameFlags & gfInfAttack) !== 0 || vars.CurrentHedgehog?.MultiShootAttacks === 0) &&
    HHHasAmmoSafe(Me, TAmmoType.amTardis) > 0 &&
    CanUseTardis(Me.Hedgehog?.Gear ?? null) &&
    random(4) < 3
  )
}

// uAI.pas:475 hog has no idea what to do: use tardis or skip
function noIdea(Me: TGear): void {
  const B = aiState.BestActions
  B.Count = 0
  FillBonuses(false)
  if (!aiMisc.bonuses.activity && (Me.AIHints & aihAmmosChanged) === 0) {
    if (canTardis(Me)) {
      AddAction(B, aia_Weapon, TAmmoType.amTardis, 80)
      AddAction(B, aia_attack, aim_push, 10)
      AddAction(B, aia_attack, aim_release, 10)
    } else {
      AddAction(B, aia_Skip, 0, 250)
    }
  }
  Me.AIHints &= ~aihAmmosChanged
}

// uAI.pas:439 attack think: Walk from every hog reachable by switching
function thinkAttack(Me: TGear): number {
  const team = vars.CurrentTeam as TTeam
  const cur = team.CurrHedgehog
  const switchImmediatelyAvailable = vars.CurAmmoGear?.Kind === TGearType.gtSwitcher
  const switchCount = Me.Hedgehog?.BotLevel === 5 ? 0 : HHHasAmmoSafe(Me, TAmmoType.amSwitch)
  let it = cur
  let switchesNum = 0
  do {
    walkSwitch(Me, team, it, switchesNum)
    it = nextHog(team, it, cur)
    switchesNum++
  } while (
    !(
      !(switchImmediatelyAvailable || switchCount > 0) ||
      stopped() ||
      it === cur ||
      aiState.BestActions.isWalkingToABetterPlace
    )
  )
  const B = aiState.BestActions
  if (B.Score < -1023 && !B.isWalkingToABetterPlace) noIdea(Me)
  // Pascal sleeps 700 ms only if the think took < 1500 ticks (StartThink's callback checks that)
  return stopped() ? 0 : 700
}

// uAI.pas:495 after the attack: walk away from danger / to crates. Pascal repeats this up to 4 times
// (100 ms apart, forever while gears move) on live state; a snapshot never changes, so one pass
// and ProcessBot thinks again after the same wait.
function thinkRetreat(Me: TGear): number {
  // BeginThink already filled them (consuming the learned walk bonuses) unless gfInfAttack
  if ((landState.GameFlags & gfInfAttack) !== 0) FillBonuses(true)
  Walk(cloneGear(Me), newActions())
  if (stopped()) return 0
  return aiState.BestActions.Count > 0 || aiMisc.bonuses.activity ? 100 : 400
}

// uAI.pas:417
function Think(Me: TGear): ThinkResult {
  aiMisc.dmgMod = 0.01 * hwFloat2Float(vars.cDamageModifier) * vars.cDamagePercent
  aiState.StartTicks = vars.GameTicks
  let delay = 100
  if (
    (Me.State & gstAttacked) === 0 ||
    vars.isInMultiShoot ||
    aiMisc.bonuses.activity ||
    (Me.AIHints & aihAmmosChanged) !== 0
  ) {
    if (aiMisc.Targets.Count > 0) delay = thinkAttack(Me)
  } else delay = thinkRetreat(Me)
  return { actions: aiState.BestActions, delay }
}

// uAI.pas:539 thinker side of StartThink (FillTargets/FillBonuses run where Think runs);
// deadline: the worker's wall-clock budget, checked wherever Pascal reads StopThinking
export function BeginThink(Me: TGear, deadline?: () => boolean): ThinkResult | null {
  aiState.BestActions = newBest()
  aiState.StopThinking = false
  deadlineReached = deadline ?? null
  aiMisc.ThinkingHH = Me
  FillTargets()
  if (aiMisc.Targets.Count === 0) return null // Pascal: OutError('AI: no targets!?')
  FillBonuses(
    (Me.State & gstAttacked) !== 0 &&
      !vars.isInMultiShoot &&
      (landState.GameFlags & gfInfAttack) === 0,
  )
  try {
    return Think(Me)
  } finally {
    deadlineReached = null
  }
}

// uAI.pas:526
function StartThink(Me: TGear): void {
  if ((Me.State & (gstAttacking | gstHHJumping | gstMoving)) !== 0 || vars.isInMultiShoot) return
  Me.State |= gstHHThinking
  Me.Message = 0
  aiState.BestActions = newBest()
  aiState.StopThinking = false
  aiState.thinkingGear = Me
  aiState.pending = null
  const gen = ++aiState.generation
  thinker.start(Me, (r) => {
    // stale: cancelled, or the turn moved on to another hog meanwhile
    if (gen !== aiState.generation || !r || aiState.thinkingGear !== Me) return
    if (vars.CurrentHedgehog?.Gear !== Me) return
    aiState.pending = r
    // uAI.pas:476 SDL_Delay(700) only when the think was quick
    const slow = r.delay === 700 && vars.GameTicks - aiState.StartTicks >= 1500
    aiState.releaseTick = vars.GameTicks + (slow ? 0 : r.delay)
  })
}

// thinking branch of ProcessBot: hand over a finished result after its delay, or give up
function whileThinking(): void {
  const p = aiState.pending
  if (p && (vars.GameTicks >= aiState.releaseTick || aiState.StopThinking)) {
    aiState.BestActions = p.actions
    endThinking()
  } else if (
    vars.GameTicks - aiState.StartTicks > cMaxAIThinkTime ||
    vars.TurnTimeLeft <= cStopThinkTime
  ) {
    aiState.StopThinking = true
    if (!p) {
      // Pascal's thread returns its best so far; a cancelled worker has none
      aiState.generation++
      thinker.stop()
      endThinking()
    }
  }
}

// uAI.pas:564 called each tick before ProcessGears for bot hogs (uGame.pas:118)
export function ProcessBot(): void {
  const g = vars.CurrentHedgehog?.Gear
  const t = vars.TurnTimeLeft
  if (!g || (g.State & gstHHDriven) === 0) return
  if (!(t < vars.cHedgehogTurnTime - 50 || t > vars.cHedgehogTurnTime)) return
  if ((g.State & gstHHThinking) !== 0) {
    whileThinking()
    return
  }
  const B = aiState.BestActions
  if (B.Pos < B.Count || t <= cStopThinkTime) {
    ProcessAction(B, g)
    return
  }
  // Pascal checkFails on leftover non-stoppable messages: wait instead
  if (g.Message !== 0) StopMessages(g.Message)
  if (g.Message !== 0) return
  StartThink(g)
  aiState.StartTicks = vars.GameTicks
}

// uAI.pas:606 + uAIMisc.initModule
export function initAI(): void {
  aiState.BestActions = newActions()
  aiState.StopThinking = false
  aiState.StartTicks = 0
  aiState.generation++
  thinker.stop()
  aiState.thinkingGear = null
  aiState.pending = null
}

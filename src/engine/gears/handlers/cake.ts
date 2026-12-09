// Port of uGearsHandlers.pas cakeStep and uGearsHandlersMess.pas doStepCake* (walks along land, explodes).
import { TestCollisionXwithGear, TestCollisionYwithGear } from "../../collisions.ts"
import {
  cHHRadius,
  EXPLAutoSound,
  gmAttack,
  gstLoser,
  gstWinner,
  lfNotCurHogCrate,
} from "../../consts.ts"
import { PlaySound, visualRandom } from "../../events.ts"
import {
  Distance,
  hwAbs,
  hwAdd,
  type hwFloat,
  hwGt,
  hwMulI,
  hwNeg,
  hwRound,
  hwSub,
  int2hwFloat,
} from "../../fixed.ts"
import { _0, _0_001 } from "../../fixedConsts.ts"
import { landState } from "../../land/land.ts"
import { TGearType, THogEffect, TSound, TVisualGearType, TWorldEdge } from "../../types.ts"
import { vars } from "../../variables.ts"
import { AddVisualGear } from "../../visual/visualGears.ts"
import type { TGear } from "../gear.ts"
import { AfterAttack } from "../hedgehog.ts"
import { DeleteGear } from "../list.ts"
import {
  AddBounceEffectForGear,
  CheckGearDrowning,
  DxDy2Angle,
  doMakeExplosion,
  ModifyDamage,
} from "../utils.ts"

// uTypes.pas:596
const cakeh = 27
interface TCakeData {
  CakeI: number
  CakePoints: { x: hwFloat; y: hwFloat }[]
}
export const newCakeData = (): TCakeData => ({
  CakeI: 0,
  CakePoints: Array.from({ length: cakeh }, () => ({ x: _0, y: _0 })),
})

// uGearsHandlers.pas:33
const dirs = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
] as const

// uGearsHandlers.pas:38
function PrevAngle(Gear: TGear, dA: number): void {
  Gear.WDTimer++
  Gear.Angle = (Gear.Angle - dA) & 3
}

// uGearsHandlers.pas:44
function NextAngle(Gear: TGear, dA: number): void {
  Gear.WDTimer++
  Gear.Angle = (Gear.Angle + dA) & 3
}

// cakeStep branch for a vertical heading (xx = 0)
function stepVertical(Gear: TGear, yy: number, xxn: number, dA: number): void {
  if (TestCollisionYwithGear(Gear, yy) !== 0) {
    PrevAngle(Gear, dA)
    return
  }
  Gear.Tag = 0
  if (TestCollisionXwithGear(Gear, xxn) !== 0) Gear.WDTimer = 0
  Gear.Y = hwAdd(Gear.Y, int2hwFloat(yy))
  if (TestCollisionXwithGear(Gear, xxn) === 0) {
    Gear.X = hwAdd(Gear.X, int2hwFloat(xxn))
    NextAngle(Gear, dA)
  }
}

// cakeStep branch for a horizontal heading (yy = 0)
function stepHorizontal(Gear: TGear, xx: number, yyn: number, dA: number): void {
  if (TestCollisionXwithGear(Gear, xx) !== 0) {
    PrevAngle(Gear, dA)
    return
  }
  Gear.Tag = 0
  if (TestCollisionYwithGear(Gear, yyn) !== 0) Gear.WDTimer = 0
  Gear.X = hwAdd(Gear.X, int2hwFloat(xx))
  if (TestCollisionYwithGear(Gear, yyn) === 0) {
    Gear.Y = hwAdd(Gear.Y, int2hwFloat(yyn))
    NextAngle(Gear, dA)
  }
}

// cakeStep world wrap / bounce edge handling
function cakeEdge(Gear: TGear): void {
  const { WorldEdge, leftX, rightX } = landState
  const x = hwRound(Gear.X)
  if (WorldEdge === TWorldEdge.weWrap && (x < leftX || x > rightX)) {
    vars.LeftImpactTimer = 150
    vars.RightImpactTimer = 150
    Gear.WDTimer = 0
    Gear.Karma = 1
  } else if (
    WorldEdge === TWorldEdge.weBounce &&
    (x - Gear.Radius < leftX || x + Gear.Radius > rightX)
  ) {
    if (x - Gear.Radius < leftX) vars.LeftImpactTimer = 333
    else vars.RightImpactTimer = 333
    Gear.Karma = 2
    Gear.WDTimer = 0
    if (Gear.Radius > 2 && hwGt(hwAbs(Gear.dX), _0_001)) AddBounceEffectForGear(Gear)
  }
}

// uGearsHandlers.pas:51 one pixel of walking along the land contour; false = stuck
export function cakeStep(Gear: TGear): boolean {
  const dA = Gear.dX.isNegative ? -1 : 1
  const d = dirs[Gear.Angle & 3] as (typeof dirs)[number]
  const n = dirs[(Gear.Angle + dA) & 3] as (typeof dirs)[number]
  if (d.x === 0) stepVertical(Gear, d.y, n.x, dA)
  if (d.y === 0) stepHorizontal(Gear, d.x, n.y, dA)
  cakeEdge(Gear)
  return Gear.WDTimer < 4
}

// uGearsHandlersMess.pas:3765
function doStepCakeExpl(Gear: TGear): void {
  vars.AllInactive = false
  Gear.Tag++
  if (Gear.Tag < 2250) return
  vars.InCinematicMode = false
  for (let gi = vars.GearsList; gi !== null; gi = gi.NextGear) {
    if (gi.Kind === TGearType.gtHedgehog) gi.State &= ~gstLoser
  }
  doMakeExplosion(hwRound(Gear.X), hwRound(Gear.Y), Gear.Boom, Gear.Hedgehog, EXPLAutoSound)
  AfterAttack()
  DeleteGear(Gear)
}

// doStepCakeDown: damage the blast would do to hog gi
function partyDmg(
  Gear: TGear,
  gi: TGear,
  o: { fX: hwFloat; fY: hwFloat; dmgBase: number },
): number {
  let dmg = 0
  const tdX = hwSub(gi.X, o.fX)
  const tdY = hwSub(gi.Y, o.fY)
  if (hwRound(hwAdd(hwAbs(tdX), hwAbs(tdY))) < o.dmgBase)
    dmg = o.dmgBase - Math.max(hwRound(Distance(tdX, tdY)), gi.Radius)
  if (dmg > 1) dmg = ModifyDamage(Math.min(Math.trunc(dmg / 2), Gear.Boom), gi)
  return dmg
}

// doStepCakeDown: mark hogs in reach winner/loser (adapted from doMakeExplosion), returns party epicness
function cakePartyHogs(Gear: TGear): number {
  const fX = int2hwFloat(hwRound(Gear.X))
  const fY = int2hwFloat(hwRound(Gear.Y))
  const dmgBase = (Gear.Boom << 1) + Math.trunc(cHHRadius / 2)
  const cur = vars.CurrentHedgehog?.Gear
  let partyEpicness = 0
  for (let gi = vars.GearsList; gi !== null; gi = gi.NextGear) {
    if (gi.Kind !== TGearType.gtHedgehog) continue
    if (partyDmg(Gear, gi, { fX, fY, dmgBase }) <= 1) continue
    if (cur === gi && gi.Hedgehog?.Effects[THogEffect.heInvulnerable] === 0) {
      gi.State |= gstLoser
      partyEpicness -= 45
    } else {
      gi.State |= gstWinner
      partyEpicness += cur === gi ? -45 : 1
    }
  }
  return partyEpicness
}

// uGearsHandlersMess.pas:3844 one coloured confetti piece (vgtEgg State 1)
function partySparkle(Gear: TGear): void {
  const sparkles = AddVisualGear(hwRound(Gear.X), hwRound(Gear.Y), TVisualGearType.vgtEgg, 1)
  if (!sparkles) return
  sparkles.dX = 0.008 * (visualRandom(100) - 50)
  sparkles.dY = -0.3 + 0.002 * (visualRandom(100) - 50)
  const c = (): number => visualRandom(210) + 45
  sparkles.Tint = ((c() << 24) | (c() << 16) | (c() << 8) | 0xff) >>> 0
  sparkles.Angle = visualRandom(360)
}

// uGearsHandlersMess.pas:3788
function doStepCakeDown(Gear: TGear): void {
  vars.AllInactive = false
  Gear.Tag++
  if (Gear.Tag < 100) return
  Gear.Tag = 0
  if (Gear.Pos !== 0) {
    Gear.Pos--
    return
  }
  const partyEpicness = cakePartyHogs(Gear)
  Gear.doStep = doStepCakeExpl
  if (partyEpicness > 6 && Math.abs(90 - Math.abs(Math.trunc(Gear.DirAngle))) < 20) {
    for (let i = 0; i <= 2 * partyEpicness; i++) partySparkle(Gear)
    vars.InCinematicMode = true
  }
  PlaySound(TSound.sndCake)
}

// doStepCakeWalk: cake passed the wrap edge (Karma 1), called after X was wrapped
function cakeWrapped(Gear: TGear): void {
  const tdx = Gear.X
  const w = int2hwFloat(landState.rightX - landState.leftX)
  Gear.X = hwRound(Gear.X) < landState.leftX ? hwAdd(Gear.X, w) : hwSub(Gear.X, w)
  Gear.Tag = 0
  if (TestCollisionXwithGear(Gear, 1) !== 0 || TestCollisionXwithGear(Gear, -1) !== 0) {
    Gear.X = tdx
    Gear.Karma = 3
  } else {
    if (TestCollisionYwithGear(Gear, 1) === 0 && TestCollisionYwithGear(Gear, -1) === 0)
      Gear.doStep = doStepCakeFall
    Gear.Karma = 4
  }
}

function resetCakePoints(Gear: TGear): void {
  const data = Gear.Data as TCakeData
  for (const p of data.CakePoints) {
    p.x = Gear.X
    p.y = Gear.Y
  }
  data.CakeI = 0
}

// doStepCakeWalk karma handling: turn around (2, 3), reset angle history (4)
function cakeKarma(Gear: TGear): void {
  if (Gear.Karma === 1) cakeWrapped(Gear)
  if (Gear.Karma === 2 || Gear.Karma === 3) {
    Gear.dX = hwNeg(Gear.dX)
    Gear.WDTimer = 0
    Gear.Angle = (Gear.Angle + 2) & 3
    if (Gear.Karma === 2) AddBounceEffectForGear(Gear)
    Gear.Tag = 0
    Gear.Karma = 4
  }
  if (Gear.Karma === 4) {
    resetCakePoints(Gear)
    Gear.Karma = 0
  }
}

// uGearsHandlersMess.pas:3861
function doStepCakeWalk(Gear: TGear): void {
  vars.AllInactive = false
  Gear.Tag++
  if (Gear.Tag < 7) return
  Gear.Health--
  Gear.Timer = Gear.Health * 10
  if (Gear.Health % 100 === 0) Gear.PortalCounter = 0
  if (Gear.Health <= 0 || (Gear.Message & gmAttack) !== 0) {
    vars.FollowGear = Gear
    Gear.RenderTimer = false
    Gear.doStep = doStepCakeDown
    return
  }
  if (Gear.Timer < 6000) Gear.RenderTimer = true
  if (!cakeStep(Gear)) Gear.doStep = doStepCakeFall
  cakeKarma(Gear)
  if (Gear.Tag === 0) {
    const data = Gear.Data as TCakeData
    data.CakeI = (data.CakeI + 1) % cakeh
    const p = data.CakePoints[data.CakeI] as { x: hwFloat; y: hwFloat }
    const tdx = hwSub(p.x, Gear.X)
    const tdy = hwSub(Gear.Y, p.y)
    p.x = Gear.X
    p.y = Gear.Y
    Gear.DirAngle = DxDy2Angle(tdx, tdy)
  }
}

// uGearsHandlersMess.pas:3971
function doStepCakeUp(Gear: TGear): void {
  vars.AllInactive = false
  Gear.Tag++
  if (Gear.Tag < 100 && Gear.FlightTime > 1) return
  Gear.Tag = 0
  if (Gear.Pos === 6 || Gear.FlightTime <= 1) {
    Gear.Pos = 6
    resetCakePoints(Gear)
    if (Gear.FlightTime <= 1 && Gear.Health > 2) Gear.Health--
    Gear.FlightTime = 0
    Gear.doStep = doStepCakeWalk
  } else {
    Gear.Pos++
  }
}

// uGearsHandlersMess.pas:4010
function doStepCakeFall(Gear: TGear): void {
  vars.AllInactive = false
  Gear.dY = hwAdd(Gear.dY, vars.cGravity)
  Gear.FlightTime++
  if (TestCollisionYwithGear(Gear, 1) === 0) {
    Gear.Y = hwAdd(Gear.Y, Gear.dY)
    if (CheckGearDrowning(Gear)) AfterAttack()
  } else {
    Gear.doStep = doStepCakeUp
  }
}

// uGearsHandlersMess.pas:4027
export function doStepCake(Gear: TGear): void {
  vars.AllInactive = false
  Gear.CollisionMask = lfNotCurHogCrate
  Gear.dY = hwMulI(vars.cMaxWindSpeed, 100)
  Gear.doStep = doStepCakeFall
}

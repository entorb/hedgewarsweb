// Port of uGearsHandlersMess.pas: thrown/launched projectiles (bazooka shell; grenades,
// mortar, cluster bomb … follow here).
import {
  EXPLAutoSound,
  EXPLDoNotTouchAny,
  EXPLDontDraw,
  EXPLNoDamage,
  EXPLNoGfx,
  EXPLPoisoned,
  gfMoreWind,
  gmAttack,
  gmDown,
  gmLeft,
  gmRight,
  gmUp,
  gstCollision,
  gstHHDriven,
  gstLoser,
  gstMoving,
  gstNotKickable,
  gsttmpFlag,
  lfNotCurHogCrate,
} from "../../consts.ts"
import { LoopSound, PlaySound, StopSoundChan, visualRandom } from "../../events.ts"
import {
  AngleCos,
  AngleSin,
  Distance,
  hwAbs,
  hwAdd,
  hwDiv,
  hwDivI,
  type hwFloat,
  hwFloat2Float,
  hwLt,
  hwMul,
  hwMulI,
  hwNeg,
  hwRound,
  hwSub,
  int2hwFloat,
  SignAs,
} from "../../fixed.ts"
import {
  _0,
  _0_1,
  _0_2,
  _0_3,
  _0_5,
  _0_8,
  _0_03,
  _0_08,
  _0_15,
  _0_001,
  _1,
  _1_5,
  _3,
  _10,
} from "../../fixedConsts.ts"
import { landState } from "../../land/land.ts"
import { GetRandom, GetRandomf, rndSign } from "../../random.ts"
import { TGearType, THogEffect, TSound, TVisualGearType, TWorldEdge } from "../../types.ts"
import { vars } from "../../variables.ts"
import { AddVisualGear } from "../../visual/visualGears.ts"
import type { TGear } from "../gear.ts"
import { AfterAttack, HedgehogChAngle } from "../hedgehog.ts"
import { AddGear, DeleteGear } from "../list.ts"
import {
  AmmoShove,
  CalcRotationDirAngle,
  CheckCollision,
  doMakeExplosion,
  WorldWrap,
} from "../utils.ts"
import { doStepFallingGear } from "./falling.ts"

// uGearsHandlersMess.pas:772
export function doStepShell(Gear: TGear): void {
  vars.AllInactive = false
  if ((landState.GameFlags & gfMoreWind) === 0) Gear.dX = hwAdd(Gear.dX, vars.cWindSpeed)
  doStepFallingGear(Gear)
  if ((Gear.State & gstCollision) !== 0) {
    doMakeExplosion(hwRound(Gear.X), hwRound(Gear.Y), Gear.Boom, Gear.Hedgehog, EXPLAutoSound)
    DeleteGear(Gear)
    return
  }
  if ((vars.GameTicks & 0x3f) === 0)
    AddVisualGear(hwRound(Gear.X), hwRound(Gear.Y), TVisualGearType.vgtSmokeTrace)
}

// the hog's voice line when a grenade lands near it (uGearsHandlersMess.pas:204 tail)
function worryVoice(gi: TGear, d: number, r: number, gearType: TGearType): void {
  const vp = gi.Hedgehog?.Team.voicepack
  if (gearType === TGearType.gtGrenade && visualRandom(2) === 0) {
    PlaySound(TSound.sndGrenade, vp)
  } else if (d <= Math.trunc(r / 2)) {
    PlaySound(TSound.sndUhOh, vp)
  } else {
    PlaySound(visualRandom(3) === 0 ? TSound.sndWhatThe : TSound.sndNooo, vp)
  }
}

// the active hog yelps (voice only)
function worryCurrentHog(gi: TGear): void {
  const vp = gi.Hedgehog?.Team.voicepack
  if (gi.FlightTime !== 0) {
    PlaySound(visualRandom(4) === 0 ? TSound.sndWhatThe : TSound.sndOops, vp)
    return
  }
  const lines = [TSound.sndWhatThe, TSound.sndOops, TSound.sndRunAway, TSound.sndRunAway]
  PlaySound(lines[visualRandom(4)] as TSound, vp)
}

// uGearsHandlersMess.pas:204 hogs near a ticking bomb panic (sound + turn away)
function makeHogsWorry(x: hwFloat, y: hwFloat, r: number, gearType: TGearType): void {
  for (let gi = vars.GearsList; gi !== null; gi = gi.NextGear) {
    if (gi.Kind !== TGearType.gtHedgehog) continue
    const hh = gi.Hedgehog
    const d = r - hwRound(Distance(hwSub(gi.X, x), hwSub(gi.Y, y)))
    if (d <= 1 || hh?.Effects[THogEffect.heInvulnerable] !== 0) continue
    if (GetRandom(2) !== 0) continue
    if (vars.CurrentHedgehog?.Gear === gi) {
      worryCurrentHog(gi)
      continue
    }
    if ((gi.State & gstMoving) === 0 && hh.Effects[THogEffect.heFrozen] === 0) {
      gi.dX = { ...gi.dX, isNegative: hwLt(x, gi.X) } // dX.isNegative := X < gi^.X
      gi.State |= gstLoser
    }
    worryVoice(gi, d, r, gearType)
  }
}

// uGearsHandlersMess.pas:586 timeout: explosion + spawn per kind
type BombTimeout = (gdX: hwFloat, x: number, y: number) => void

function clusterTimeout(gdX: hwFloat, x: number, y: number): void {
  for (let i = 0; i <= 4; i++) {
    const dX = hwAdd(rndSign(hwMul(GetRandomf(), _0_1)), hwDivI(gdX, 5))
    const dY = hwMul(hwSub(GetRandomf(), _3), _0_08)
    vars.FollowGear = AddGear(x, y, TGearType.gtCluster, 0, dX, dY, 25)
  }
}

function melonTimeout(gdX: hwFloat, x: number, y: number): void {
  for (let i = 0; i <= 5; i++) {
    const dX = hwAdd(rndSign(hwMul(GetRandomf(), _0_1)), hwDivI(gdX, 5))
    const dY = hwMul(hwSub(GetRandomf(), _1_5), _0_3)
    const piece = AddGear(x, y, TGearType.gtMelonPiece, 0, dX, dY, 75) as TGear
    vars.FollowGear = piece
    piece.DirAngle = i * 60
  }
}

function hellishTimeout(_gdX: hwFloat, x: number, y: number): void {
  for (let i = 0; i <= 127; i++) {
    const dX = hwMul(hwMul(AngleCos(i * 16), _0_5), hwAdd(GetRandomf(), _1))
    const dY = hwMul(hwMul(AngleSin(i * 16), _0_5), hwAdd(GetRandomf(), _1))
    const even = i % 2 === 0
    AddGear(x, y, TGearType.gtFlame, even ? gsttmpFlag : 0, dX, dY, 0)
    AddGear(x, y, TGearType.gtFlame, even ? 0 : gsttmpFlag, dX, hwNeg(dY), 0)
  }
}

function gasTimeout(_gdX: hwFloat, x: number, y: number): void {
  for (let i = 0; i <= 2; i++) {
    const rx = GetRandom(60)
    const ry = GetRandom(40)
    vars.FollowGear = AddGear(x - 30 + rx, y - 20 + ry, TGearType.gtPoisonCloud, 0, _0, _0, 0)
  }
}

const bombTimeouts: Partial<Record<TGearType, BombTimeout>> = {
  [TGearType.gtClusterBomb]: clusterTimeout,
  [TGearType.gtWatermelon]: melonTimeout,
  [TGearType.gtHellishBomb]: hellishTimeout,
  [TGearType.gtGasBomb]: gasTimeout,
}

function bombTimeout(Gear: TGear): void {
  const x = hwRound(Gear.X)
  const y = hwRound(Gear.Y)
  const gdX = Gear.dX // before the blast pushes the bomb itself
  doMakeExplosion(x, y, Gear.Boom, Gear.Hedgehog, EXPLAutoSound)
  bombTimeouts[Gear.Kind]?.(gdX, x, y)
}

// uGearsHandlersMess.pas:572 worry radius at Timer = 1000 (gas bomb 50, the rest Boom)
const worryKinds = new Set<TGearType>([
  TGearType.gtGrenade,
  TGearType.gtClusterBomb,
  TGearType.gtWatermelon,
  TGearType.gtHellishBomb,
])

// ball gun ball: explodes silently on touching anything once armed
function ballCollide(Gear: TGear): void {
  if (Gear.Kind !== TGearType.gtBall || (Gear.State & gsttmpFlag) === 0) return
  CheckCollision(Gear)
  if ((Gear.State & gstCollision) !== 0)
    doMakeExplosion(
      hwRound(Gear.X),
      hwRound(Gear.Y),
      Gear.Boom,
      Gear.Hedgehog,
      EXPLDontDraw | EXPLNoGfx,
    )
}

function bombVisuals(Gear: TGear): void {
  if (Gear.Kind === TGearType.gtGasBomb && vars.GameTicks % 200 === 0) {
    const vg = AddVisualGear(hwRound(Gear.X), hwRound(Gear.Y), TVisualGearType.vgtSmokeWhite)
    if (vg) vg.Tint = 0xff_c0_c0_00
  }
}

function hellishFlight(Gear: TGear): void {
  if (Gear.Timer === 3000) {
    Gear.nImpactSounds = 0
    PlaySound(TSound.sndHellish)
  }
  if ((vars.GameTicks & 0x3f) === 0 && (Gear.State & gstCollision) === 0)
    AddVisualGear(hwRound(Gear.X), hwRound(Gear.Y), TVisualGearType.vgtEvilTrace)
}

// uGearsHandlersMess.pas:572 grenade, cluster bomb, watermelon, hellish bomb, gas bomb, ball
export function doStepBomb(Gear: TGear): void {
  vars.AllInactive = false
  doStepFallingGear(Gear)
  Gear.Timer--
  if (Gear.Timer === 1000) {
    if (worryKinds.has(Gear.Kind)) makeHogsWorry(Gear.X, Gear.Y, Gear.Boom, Gear.Kind)
    else if (Gear.Kind === TGearType.gtGasBomb) makeHogsWorry(Gear.X, Gear.Y, 50, Gear.Kind)
  }
  ballCollide(Gear)
  bombVisuals(Gear)
  if (Gear.Timer === 0) {
    bombTimeout(Gear)
    DeleteGear(Gear)
    return
  }
  CalcRotationDirAngle(Gear)
  if (Gear.Kind === TGearType.gtHellishBomb) hellishFlight(Gear)
}

// uGearsHandlersMess.pas:754 cluster bomb fragment, melon piece
export function doStepCluster(Gear: TGear): void {
  vars.AllInactive = false
  doStepFallingGear(Gear)
  if ((Gear.State & gstCollision) !== 0) {
    doMakeExplosion(hwRound(Gear.X), hwRound(Gear.Y), Gear.Boom, Gear.Hedgehog, EXPLAutoSound)
    DeleteGear(Gear)
    return
  }
  if (Gear.Kind === TGearType.gtMelonPiece) {
    CalcRotationDirAngle(Gear)
  } else if ((vars.GameTicks & 0x1f) === 0) {
    AddVisualGear(hwRound(Gear.X), hwRound(Gear.Y), TVisualGearType.vgtSmokeTrace)
  }
}

// uGearsHandlersMess.pas:3559 mortar: explodes into 5 cluster fragments flung back along the shot
export function doStepMortar(Gear: TGear): void {
  vars.AllInactive = false
  const gdX = hwMul({ ...Gear.dX, isNegative: !Gear.dX.isNegative }, _0_2)
  const gdY = hwMul({ ...Gear.dY, isNegative: !Gear.dY.isNegative }, _0_2)
  doStepFallingGear(Gear)
  if ((Gear.State & gstCollision) !== 0) {
    doMakeExplosion(hwRound(Gear.X), hwRound(Gear.Y), Gear.Boom, Gear.Hedgehog, EXPLAutoSound)
    for (let i = 0; i <= 4; i++) {
      const dX = hwAdd(gdX, hwMul(rndSign(GetRandomf()), _0_03))
      const dY = hwAdd(gdY, hwMul(rndSign(GetRandomf()), _0_03))
      AddGear(hwRound(Gear.X), hwRound(Gear.Y), TGearType.gtCluster, 0, dX, dY, 25)
    }
    DeleteGear(Gear)
    return
  }
  if ((vars.GameTicks & 0x3f) === 0)
    AddVisualGear(hwRound(Gear.X), hwRound(Gear.Y), TVisualGearType.vgtSmokeTrace)
}

// uGearsHandlersMess.pas:2347 dynamite: fuse ticks, Tag drives the burning-fuse sprite
export function doStepDynamite(Gear: TGear): void {
  doStepFallingGear(Gear)
  vars.AllInactive = false
  if (Gear.Timer % 166 === 0) Gear.Tag++
  if (Gear.Timer === 1000) makeHogsWorry(Gear.X, Gear.Y, 75, Gear.Kind)
  if (Gear.Timer === 0) {
    doMakeExplosion(hwRound(Gear.X), hwRound(Gear.Y), Gear.Boom, Gear.Hedgehog, EXPLAutoSound)
    DeleteGear(Gear)
    return
  }
  Gear.Timer--
}

// uGearsHandlersMess.pas:3714 poison cloud: drifts with the wind, poisons hogs inside every 256 ticks
export function doStepPoisonCloud(Gear: TGear): void {
  if (landState.WorldEdge !== TWorldEdge.weBounce) WorldWrap(Gear)
  if (Gear.Timer === 0) {
    DeleteGear(Gear)
    return
  }
  Gear.Timer--
  Gear.X = hwAdd(Gear.X, Gear.dX)
  Gear.Y = hwAdd(Gear.Y, Gear.dY)
  Gear.dX = hwAdd(Gear.dX, hwDivI(vars.cWindSpeed, 4))
  Gear.dY = hwAdd(Gear.dY, hwDivI(vars.cGravity, 100))
  if ((vars.GameTicks & 0xff) === 0)
    doMakeExplosion(
      hwRound(Gear.X),
      hwRound(Gear.Y),
      Gear.Boom,
      Gear.Hedgehog,
      EXPLDontDraw | EXPLNoGfx | EXPLNoDamage | EXPLDoNotTouchAny | EXPLPoisoned,
    )
  if ((Gear.State & gsttmpFlag) === 0) vars.AllInactive = false
}

// Pascal `dX.QWordValue / 21474836480` (|dX| / 5) added to a dust particle's dX
function snowDust(Gear: TGear, x: number, y: number): void {
  const particle = AddVisualGear(x, y, TVisualGearType.vgtDust)
  if (particle) particle.dX += (Gear.dX.Round * 4_294_967_296 + Gear.dX.Frac) / 21_474_836_480
}

// uGearsHandlersMess.pas:4128 mudball: wind-driven, shoves (no damage) on impact
export function doStepSnowball(Gear: TGear): void {
  vars.AllInactive = false
  if ((landState.GameFlags & gfMoreWind) === 0) Gear.dX = hwAdd(Gear.dX, vars.cWindSpeed)
  const gdX = Gear.dX
  const gdY = Gear.dY
  doStepFallingGear(Gear)
  CalcRotationDirAngle(Gear)
  if ((Gear.State & gstCollision) !== 0) {
    const kick = hwRound(hwDivI(hwMulI(hwAdd(hwAbs(gdX), hwAbs(gdY)), Gear.Boom), 10_000))
    Gear.dX = gdX
    Gear.dY = gdY
    AmmoShove(Gear, 0, kick)
    for (let i = 15 + Math.trunc(kick / 10); i >= 0; i--)
      snowDust(Gear, hwRound(Gear.X) + visualRandom(25), hwRound(Gear.Y) + visualRandom(25))
    DeleteGear(Gear)
    return
  }
  if ((vars.GameTicks & 0x1f) === 0 && visualRandom(3) === 0)
    snowDust(Gear, hwRound(Gear.X), hwRound(Gear.Y))
}

// uGearsHandlersMess.pas:4286 ball gun working step: a ball every 100 ticks while Timer runs
function doStepBallgunWork(Gear: TGear): void {
  vars.AllInactive = false
  Gear.Timer--
  const HHGear = Gear.Hedgehog?.Gear ?? null
  if (HHGear === null) {
    DeleteGear(Gear)
    return
  }
  HedgehogChAngle(HHGear)
  // GetLaunchX/Y are 0 in 1.0.3
  const gX = hwRound(Gear.X)
  const gY = hwRound(Gear.Y)
  if (Gear.Timer % 100 === 0) {
    const rx = rndSign(hwMul(GetRandomf(), _0_1))
    const ry = rndSign(hwMul(GetRandomf(), _0_1))
    const dX = hwAdd(SignAs(hwMul(AngleSin(HHGear.Angle), _0_8), HHGear.dX), rx)
    const dY = hwAdd(hwMul(AngleCos(HHGear.Angle), hwNeg(_0_8)), ry)
    const ball = AddGear(gX, gY, TGearType.gtBall, 0, dX, dY, 0) as TGear
    ball.CollisionMask = lfNotCurHogCrate
    PlaySound(TSound.sndGun)
  }
  if (Gear.Timer === 0 || (HHGear.State & gstHHDriven) === 0) {
    HHGear.State &= ~gstNotKickable
    DeleteGear(Gear)
    AfterAttack()
  }
}

// uGearsHandlersMess.pas:4273 ball gun: hog may only aim while it runs
export function doStepBallgun(Gear: TGear): void {
  const HHGear = Gear.Hedgehog?.Gear as TGear
  HHGear.Message &= ~(gmUp | gmDown)
  HHGear.State |= gstNotKickable
  Gear.doStep = doStepBallgunWork
}

// uGearsHandlersMess.pas:693,6286 shared flame burst of molotov/napalm: `n` rows, 4 mirrored flames each
function flameBurst(c: { gX: number; gY: number; n: number; scale: hwFloat; State: number }): void {
  for (let i = 0; i <= c.n; i++) {
    const dX = hwMul(
      hwMul(AngleCos(i * 2), hwMulI(c.scale, Math.trunc(i / 5))),
      hwAdd(GetRandomf(), _1),
    )
    const dY = hwMul(hwMul(AngleSin(i * 8), _0_5), hwAdd(GetRandomf(), _1))
    AddGear(c.gX, c.gY, TGearType.gtFlame, c.State, dX, dY, 0)
    AddGear(c.gX, c.gY, TGearType.gtFlame, c.State, dX, hwNeg(dY), 0)
    AddGear(c.gX, c.gY, TGearType.gtFlame, c.State, hwNeg(dX), dY, 0)
    AddGear(c.gX, c.gY, TGearType.gtFlame, c.State, hwNeg(dX), hwNeg(dY), 0)
  }
}

// uGearsHandlersMess.pas:724 glass shards (vgtEgg frame 2, tinted)
function molotovGlass(Gear: TGear, gX: number, gY: number): void {
  for (let i = 0; i <= 4; i++) {
    const glass = AddVisualGear(
      gX + visualRandom(7) - 3,
      gY + visualRandom(7) - 3,
      TVisualGearType.vgtEgg,
    )
    if (!glass) continue
    glass.Frame = 2
    glass.Tint = (0x41_b8_3e_d0 - i * 0x10_08_10_00) >>> 0
    glass.dX += hwFloat2Float(Gear.dX) / 2
    glass.Angle = visualRandom(360)
    glass.FrameTicks = 750
  }
}

// uGearsHandlersMess.pas:693 molotov: flies, smokes, bursts into 100 sticky flames on impact
export function doStepMolotov(Gear: TGear): void {
  vars.AllInactive = false
  doStepFallingGear(Gear)
  CalcRotationDirAngle(Gear)
  const speed = Math.abs(hwFloat2Float(Gear.dX)) + Math.abs(hwFloat2Float(Gear.dY))
  const s = Math.max(32, 152 - Math.round(speed * 120)) + visualRandom(10)
  if (vars.GameTicks % s === 0) {
    const a = ((Gear.DirAngle + (Gear.dX.isNegative ? 130 : 50)) * Math.PI) / 180
    const smoke = AddVisualGear(
      hwRound(Gear.X) - Math.round(Math.cos(a) * 20),
      hwRound(Gear.Y) - Math.round(Math.sin(a) * 20),
      TVisualGearType.vgtSmoke,
    )
    if (smoke) smoke.Scale = 0.75
  }
  if ((Gear.State & gstCollision) !== 0) {
    PlaySound(TSound.sndMolotov)
    const gX = hwRound(Gear.X)
    const gY = hwRound(Gear.Y)
    molotovGlass(Gear, gX, gY)
    flameBurst({ gX, gY, n: 24, scale: _0_15, State: gsttmpFlag })
    DeleteGear(Gear)
  }
}

// uGearsHandlersMess.pas:6286 napalm bomb: flame burst on impact, or a flame line when the timer ends
export function doStepNapalmBomb(Gear: TGear): void {
  vars.AllInactive = false
  doStepFallingGear(Gear)
  if (Gear.Timer > 0 && (Gear.State & gstCollision) !== 0) {
    doMakeExplosion(hwRound(Gear.X), hwRound(Gear.Y), 10, Gear.Hedgehog, EXPLAutoSound)
    flameBurst({ gX: hwRound(Gear.X), gY: hwRound(Gear.Y), n: 10, scale: _0_1, State: 0 })
    DeleteGear(Gear)
    return
  }
  if (Gear.Timer === 0) {
    doMakeExplosion(hwRound(Gear.X), hwRound(Gear.Y), 10, Gear.Hedgehog, EXPLAutoSound)
    for (let i = -19; i <= 19; i++) {
      vars.FollowGear = AddGear(
        hwRound(Gear.X) + Math.trunc(i / 3),
        hwRound(Gear.Y),
        TGearType.gtFlame,
        0,
        hwMulI(_0_001, i),
        _0,
        0,
      )
    }
    DeleteGear(Gear)
    return
  }
  if ((vars.GameTicks & 0x3f) === 0)
    AddVisualGear(hwRound(Gear.X), hwRound(Gear.Y), TVisualGearType.vgtSmokeTrace)
  Gear.Timer--
}

// uGearsHandlersMess.pas:5820 flame spread speed Tag (5..20) follows left/right while aiming
function flamethrowerTag(Gear: TGear, HHGear: TGear): void {
  if ((vars.GameTicks & 0xff) !== 0) return
  if ((HHGear.Message & gmRight) !== 0) {
    if (HHGear.dX.isNegative && Gear.Tag < 20) Gear.Tag++
    else if (Gear.Tag > 5) Gear.Tag--
  } else if ((HHGear.Message & gmLeft) !== 0) {
    if (HHGear.dX.isNegative && Gear.Tag > 5) Gear.Tag--
    else if (Gear.Tag < 20) Gear.Tag++
  }
}

// uGearsHandlersMess.pas:5820 one flame, optionally also a non-sticky one every 30th Health
function flamethrowerSpawn(Gear: TGear, HHGear: TGear): void {
  const rx = rndSign(hwMul(GetRandomf(), _0_1))
  const ry = rndSign(hwMul(GetRandomf(), _0_1))
  const speed = hwMul(_0_5, hwDiv(_10, int2hwFloat(Gear.Tag)))
  const gX = hwRound(Gear.X)
  const gY = hwRound(Gear.Y)
  const dX = hwAdd(SignAs(hwMul(AngleSin(HHGear.Angle), speed), HHGear.dX), rx)
  const dY = hwAdd(hwMul(AngleCos(HHGear.Angle), hwNeg(speed)), ry)
  const states = Gear.Health % 30 === 0 ? [gsttmpFlag, 0] : [gsttmpFlag]
  for (const st of states) {
    const flame = AddGear(gX, gY, TGearType.gtFlame, st, dX, dY, 0) as TGear
    flame.CollisionMask = lfNotCurHogCrate
  }
}

// uGearsHandlersMess.pas:5820 flamethrower working step: a flame per Tag ticks until fuel (Health) is spent
// shortcut: fuel counter texture not ported, add with the HUD
function doStepFlamethrowerWork(Gear: TGear): void {
  vars.AllInactive = false
  const HHGear = Gear.Hedgehog?.Gear ?? null
  if (HHGear === null) {
    StopSoundChan(Gear.SoundChannel, 300)
    DeleteGear(Gear)
    return
  }
  HedgehogChAngle(HHGear)
  flamethrowerTag(Gear, HHGear)
  Gear.Timer--
  if (Gear.Timer === 0) {
    Gear.Health--
    if (Gear.Health % 5 === 0) flamethrowerSpawn(Gear, HHGear)
    Gear.Timer = Gear.Tag
  }
  if (Gear.Health === 0 || (HHGear.State & gstHHDriven) === 0) {
    HHGear.Message &= ~(gmAttack | gmLeft | gmRight)
    HHGear.State &= ~gstNotKickable
    StopSoundChan(Gear.SoundChannel, 300)
    DeleteGear(Gear)
    AfterAttack()
  }
}

// uGearsHandlersMess.pas:5903 flamethrower: hog may only aim (up/down) while it runs
export function doStepFlamethrower(Gear: TGear): void {
  const HHGear = Gear.Hedgehog?.Gear as TGear
  HHGear.Message &= ~(gmUp | gmDown | gmLeft | gmRight)
  HHGear.State |= gstNotKickable
  Gear.SoundChannel = LoopSound(TSound.sndFlamethrower, 20)
  Gear.doStep = doStepFlamethrowerWork
}

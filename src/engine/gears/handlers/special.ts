// Port of uGearsHandlersMess.pas: piano strike, land gun (and its land flakes).
import { OnUsedAmmo } from "../../ammos.ts"
import {
  EXPLAutoSound,
  gmAttack,
  gmDown,
  gmLeft,
  gmRight,
  gmSlot,
  gmUp,
  gstAttacking,
  gstChooseTarget,
  gstCollision,
  gstDrowning,
  gstHHDriven,
  gstInvisible,
  gstMoving,
  gstNotKickable,
  gsttmpFlag,
  lfAllObjMask,
  lfBasic,
  lfDamaged,
  lfNotCurHogCrate,
  lfObject,
} from "../../consts.ts"
import { emit, LoopSound, PauseMusic, PlaySound, ResumeMusic, StopSoundChan } from "../../events.ts"
import {
  AngleCos,
  AngleSin,
  hwAdd,
  hwDivI,
  type hwFloat,
  hwMul,
  hwMulI,
  hwNeg,
  hwRound,
  hwSub,
  int2hwFloat,
  SignAs,
} from "../../fixed.ts"
import { _0, _0_1, _3, _50, _128 } from "../../fixedConsts.ts"
import { landState, pixelIndex } from "../../land/land.ts"
import { spriteImage } from "../../land/placement.ts"
import { AMask } from "../../land/surface.ts"
import { GetRandom, GetRandomf, rndSign } from "../../random.ts"
import { TGearType, TSound, TSprite, TVisualGearType, TWorldEdge } from "../../types.ts"
import { vars } from "../../variables.ts"
import { AddVisualGear } from "../../visual/visualGears.ts"
import type { TGear } from "../gear.ts"
import { AfterAttack, HedgehogChAngle } from "../hedgehog.ts"
import { AddGear, DeleteGear } from "../list.ts"
import { CheckCollision, CheckGearDrowning, doMakeExplosion } from "../utils.ts"
import { doStepFallingGear } from "./falling.ts"

const cVisibleWater = 128 // uConsts.pas:172

// uGearsHandlersMess.pas:5471 piano strike start: refuse at bounce walls, hide the hog, fall from the sky
export function doStepPiano(Gear: TGear): void {
  vars.AllInactive = false
  const hh = Gear.Hedgehog
  const HHGear = hh?.Gear ?? null
  const { WorldEdge, leftX, rightX } = landState
  const x = hwRound(Gear.X)
  if (WorldEdge === TWorldEdge.weBounce && (x - Gear.Radius < leftX || x + Gear.Radius > rightX)) {
    if (HHGear !== null) {
      HHGear.Message &= ~gmAttack
      HHGear.State &= ~gstAttacking
      HHGear.State |= gstChooseTarget
      vars.isCursorVisible = true
    }
    DeleteGear(Gear)
    PlaySound(TSound.sndDenied)
    return
  }
  vars.isCursorVisible = false
  if (hh !== null && HHGear !== null) {
    PlaySound(TSound.sndIncoming, hh.Team.voicepack)
    // tuck the hedgehog away until the piano attack is completed
    hh.Unplaced = true
    HHGear.X = _0
    HHGear.Y = _0
  }
  PauseMusic()
  Gear.doStep = doStepPianoWork
}

// uGearsHandlersMess.pas:5499 plays the piano notes bound to the slot keys while the piano falls
function playNotes(Gear: TGear): void {
  const hh = vars.CurrentHedgehog
  const hog = hh?.Gear
  if (hog == null || (hog.Message & gmSlot) === 0) return
  if (hog.MsgParam >= 0 && hog.MsgParam <= 8) PlaySound((TSound.sndPiano0 + hog.MsgParam) as TSound)
  AddVisualGear(hwRound(Gear.X), hwRound(Gear.Y), TVisualGearType.vgtNote)
  hog.MsgParam = 0
  hog.Message &= ~gmSlot
}

// uGearsHandlersMess.pas:5546,5575 the piano hit the water: the caster is drowned in its place
function sacrificeCaster(Gear: TGear): void {
  Gear.Y = hwAdd(Gear.Y, _50)
  const hh = vars.CurrentHedgehog as NonNullable<typeof vars.CurrentHedgehog>
  OnUsedAmmo(hh)
  hh.stats.Sacrificed = true
  const hog = hh.Gear
  if (hog === null) {
    ResumeMusic()
    return
  }
  // drown the hedgehog (could just delete it, but this gets a caption)
  hog.Active = true
  hog.X = Gear.X
  hog.Y = hwAdd(int2hwFloat(landState.cWaterLine + cVisibleWater), _128)
  hh.Unplaced = false
  if (vars.TagTurnTimeLeft === 0) vars.TagTurnTimeLeft = vars.TurnTimeLeft
  vars.TurnTimeLeft = 0
  ResumeMusic()
}

// uGearsHandlersMess.pas:5584 impact: three explosions, bounce back up
function pianoImpact(Gear: TGear, odY: hwFloat): void {
  const r0 = GetRandom(Math.trunc(Gear.Boom / 4) + 1)
  const r1 = GetRandom(Math.trunc(Gear.Boom / 4) + 1)
  const x = hwRound(Gear.X)
  const y = hwRound(Gear.Y)
  const half = Math.trunc(Gear.Boom / 2)
  doMakeExplosion(x - 30 - r0, y + 40, half + r1, Gear.Hedgehog, 0)
  doMakeExplosion(x + 30 + r1, y + 40, half + r0, Gear.Hedgehog, 0)
  doMakeExplosion(x, y, Gear.Boom + r0, Gear.Hedgehog, EXPLAutoSound)
  for (let i = 0; i <= 4; i++) AddVisualGear(x, y, TVisualGearType.vgtNote)
  Gear.dY = hwSub(hwMulI(vars.cGravity, 2), odY)
  Gear.Pos++
}

// uGearsHandlersMess.pas:5515
function doStepPianoWork(Gear: TGear): void {
  vars.AllInactive = false
  playNotes(Gear)
  const fall = hwMulI(vars.cGravity, 2)
  if (Gear.Pos === 5) {
    // after the fifth impact it just falls through the land
    Gear.dY = hwAdd(Gear.dY, fall)
    Gear.Y = hwAdd(Gear.Y, Gear.dY)
    if (CheckGearDrowning(Gear)) {
      sacrificeCaster(Gear)
    }
    return
  }
  const odY = Gear.dY
  doStepFallingGear(Gear)
  if ((Gear.State & gstDrowning) !== 0) {
    sacrificeCaster(Gear)
  } else if ((Gear.State & gstCollision) === 0) {
    Gear.dY = hwAdd(Gear.dY, fall) // falls faster so the attack does not take too long
  } else {
    pianoImpact(Gear, odY)
  }
}

// uGearsHandlersMess.pas:5994 land gun start: the hog may only aim while it runs
export function doStepLandGun(Gear: TGear): void {
  const HHGear = Gear.Hedgehog?.Gear as TGear
  HHGear.Message &= ~(gmUp | gmDown | gmLeft | gmRight | gmAttack)
  HHGear.State |= gstNotKickable
  Gear.SoundChannel = LoopSound(TSound.sndLandGun)
  Gear.doStep = doStepLandGunWork
}

// uGearsHandlersMess.pas:5936 left/right change the flow rate (Tag = ticks between flakes)
function landGunRate(Gear: TGear, HHGear: TGear): void {
  if ((vars.GameTicks & 0xff) !== 0) return
  if ((HHGear.Message & gmRight) !== 0) {
    if (HHGear.dX.isNegative && Gear.Tag < 20) Gear.Tag++
    else if (Gear.Tag > 5) Gear.Tag--
  } else if ((HHGear.Message & gmLeft) !== 0) {
    if (HHGear.dX.isNegative && Gear.Tag > 5) Gear.Tag--
    else if (Gear.Tag < 20) Gear.Tag++
  }
}

// uGearsHandlersMess.pas:5957 one flake of land leaves the nozzle
function spitLand(Gear: TGear, HHGear: TGear): void {
  Gear.Health--
  const rx = rndSign(hwMul(GetRandomf(), _0_1))
  const ry = rndSign(hwMul(GetRandomf(), _0_1))
  const speed = hwDivI(_3, Gear.Tag)
  // GetLaunchX/Y are 0 in 1.0.3
  const flake = AddGear(
    hwRound(Gear.X),
    hwRound(Gear.Y),
    TGearType.gtFlake,
    gsttmpFlag,
    hwAdd(SignAs(hwMul(AngleSin(HHGear.Angle), speed), HHGear.dX), rx),
    hwAdd(hwMul(AngleCos(HHGear.Angle), hwNeg(speed)), ry),
    0,
  ) as TGear
  flake.CollisionMask = lfNotCurHogCrate
  Gear.Timer = Gear.Tag
}

// uGearsHandlersMess.pas:5920
function doStepLandGunWork(Gear: TGear): void {
  vars.AllInactive = false
  const HHGear = Gear.Hedgehog?.Gear ?? null
  if (HHGear === null) {
    StopSoundChan(Gear.SoundChannel)
    DeleteGear(Gear)
    return
  }
  HedgehogChAngle(HHGear)
  landGunRate(Gear, HHGear)
  Gear.Timer--
  if (Gear.Timer === 0) spitLand(Gear, HHGear)
  if (
    Gear.Health === 0 ||
    (HHGear.State & gstHHDriven) === 0 ||
    (HHGear.Message & gmAttack) !== 0
  ) {
    HHGear.Message &= ~(gmAttack | gmLeft | gmRight)
    HHGear.State &= ~gstNotKickable
    StopSoundChan(Gear.SoundChannel)
    DeleteGear(Gear)
    AfterAttack()
  } else if ((vars.GameTicks & 0x3f) === 0) {
    // the view shows the remaining fuel (Health div 10) from Damage
    Gear.Damage = Math.trunc(Gear.Health / 10)
  }
}

// uGearsHandlersMess.pas:4942 paint the 3x3 snow sprite into the land in the flake's tint
function drawFlake(Gear: TGear, xx: number, yy: number): void {
  const { Land, LandPixels, LAND_WIDTH, LAND_HEIGHT } = landState
  const img = spriteImage(TSprite.sprSnow)
  const t = Gear.Tint
  const rgb = ((t >>> 24) | (((t >>> 16) & 0xff) << 8) | (((t >>> 8) & 0xff) << 16)) >>> 0
  for (let py = 0; py < img.height; py++) {
    for (let px = 0; px < img.width; px++) {
      const lx = xx + px
      const ly = yy + py
      const inside = ly >= 0 && ly < LAND_HEIGHT && lx >= 0 && lx < LAND_WIDTH
      if (!inside || ((Land[ly * LAND_WIDTH + lx] as number) & lfAllObjMask) !== 0) continue
      const li = ly * LAND_WIDTH + lx
      const pi = pixelIndex(lx, ly)
      if ((Land[li] as number) <= lfAllObjMask) {
        landState.LandDirty[Math.trunc(yy / 32) * (LAND_WIDTH >> 5) + Math.trunc(xx / 32)] = 1
        Land[li] = (LandPixels[pi] as number) === 0 ? lfDamaged | lfObject : lfDamaged | lfBasic
      }
      LandPixels[pi] = (rgb | ((img.pixels[py * img.width + px] as number) & AMask)) >>> 0
    }
  }
  const x = Math.max(0, xx)
  const y = Math.max(0, yy)
  emit({
    type: "landChanged",
    rect: {
      x,
      y,
      w: Math.min(xx + img.width, LAND_WIDTH) - x,
      h: Math.min(yy + img.height, LAND_HEIGHT) - y,
    },
  })
}

// uGearsHandlersMess.pas:825 land gun flake (gstTmpFlag). shortcut: the snow-weather flake gear is a visual gear here
export function doStepSnowflake(Gear: TGear): void {
  if ((Gear.State & gsttmpFlag) === 0) return
  Gear.Pos++
  Gear.State &= ~gstInvisible
  doStepFallingGear(Gear)
  CheckCollision(Gear)
  if ((Gear.State & gstCollision) === 0 && (Gear.State & gstMoving) !== 0) return
  let xx = hwRound(Gear.X)
  const yy = hwRound(Gear.Y)
  const { WorldEdge, leftX, rightX } = landState
  if (WorldEdge === TWorldEdge.weWrap && (xx < leftX + 3 || xx > rightX - 3)) {
    xx = xx < leftX + 3 ? rightX - 3 : leftX + 3
    Gear.X = int2hwFloat(xx)
  }
  if (Gear.Pos > 20 && vars.CurAmmoGear?.Kind !== TGearType.gtRope) drawFlake(Gear, xx, yy)
  DeleteGear(Gear)
}

// Port of uVisualGearsList.pas / uVisualGearsHandlers.pas (subset: vgtExplosion, vgtSmoke, vgtLineTrail,
// vgtSmokeTrace, vgtHealthTag, vgtSmallDamageTag). Render-only and unsynced: randomness only via visualRandom, never GetRandom.

import { CheckCoordInWater } from "../collisions.ts"
import { cHHRadius } from "../consts.ts"
import { visualRandom } from "../events.ts"
import { hwFloat2Float } from "../fixed.ts"
import type { TGear, THedgehog } from "../gears/gear.ts"
import { landState } from "../land/land.ts"
import { TVisualGearType } from "../types.ts"
import { vars } from "../variables.ts"
import {
  doStepAmmo,
  doStepBigExplosion,
  doStepBubble,
  doStepChunk,
  doStepCloud,
  doStepDroplet,
  doStepDust,
  doStepExpl,
  doStepExplosion,
  doStepFeather,
  doStepFire,
  doStepFlake,
  doStepNoPlaceWarn,
  doStepNote,
  doStepShell,
  doStepSmokeRing,
  doStepSteam,
  doStepStraightShot,
  doStepTimed,
  initParticle,
  layerParticle,
} from "./particles.ts"

// uVisualGearsList.pas:33
export const cExplFrameTicks = 110
// uVariables.pas cDrownSpeedf
const cDrownSpeedf = 0.06

export interface TVisualGear {
  uid: number
  Kind: TVisualGearType
  X: number
  Y: number
  dX: number
  dY: number
  Frame: number
  FrameTicks: number
  State: number
  Timer: number
  Scale: number
  Angle: number
  dAngle: number
  tdX: number
  tdY: number
  Tag: number
  Tint: number
  Alpha: number
  Hedgehog: TGear["Hedgehog"] | null
  Text: string
  Layer: number
  doStep: (g: TVisualGear, Steps: number) => void
}

let VGCounter = 0
export const VisualGears: TVisualGear[] = []

export function initVisualGears(): void {
  VGCounter = 0
  VisualGears.length = 0
}

// uVisualGearsHandlers.pas:417
function doStepSmoke(Gear: TVisualGear, Steps: number): void {
  Gear.X += (vars.cWindSpeedf + Gear.dX) * Steps
  Gear.Y -= (cDrownSpeedf + Gear.dY) * Steps
  Gear.dX += vars.cWindSpeedf * 0.3 * Steps
  if (Gear.FrameTicks > Steps) {
    Gear.FrameTicks -= Steps
  } else if (Gear.Frame === 0) {
    DeleteVisualGear(Gear)
  } else {
    if (visualRandom(2) === 0) Gear.Frame--
    Gear.FrameTicks = cExplFrameTicks
  }
}

// uVisualGearsHandlers.pas:700 doStepHealthTagWork
function doStepHealthTagWork(Gear: TVisualGear, Steps: number): void {
  if (Steps > Gear.Timer) {
    DeleteVisualGear(Gear)
    return
  }
  Gear.Timer -= Steps
  Gear.Y += Gear.dY * Steps
  Gear.X += Gear.dX * Steps
}

// uVisualGearsHandlers.pas:704 doStepHealthTagWorkUnderWater
function doStepHealthTagWorkUnderWater(Gear: TVisualGear, Steps: number): void {
  if (Math.round(Gear.Y) - 10 < landState.cWaterLine) {
    DeleteVisualGear(Gear)
    return
  }
  Gear.X += Gear.dX * Steps
  Gear.Y += Gear.dY * Steps
}

// uVisualGearsHandlers.pas:715 (the text texture and `Y - Tex.h` offset belong to the view)
function doStepHealthTag(Gear: TVisualGear, Steps: number): void {
  Gear.doStep = doStepHealthTagWork
  if (Math.round(Gear.Y) > landState.cWaterLine && Gear.Frame === 0 && Gear.FrameTicks === 0)
    Gear.doStep = doStepHealthTagWorkUnderWater
  if (Steps > 1) Gear.doStep(Gear, Steps - 1)
}

// uVisualGearsHandlers.pas doStepSpeechBubbleWork (Lua-only non-hedgehog Frame path not ported).
// X/Y = bubble bottom-left: the view draws the texture up from there, Pascal's `Tex.w div 2` and
// `Tex.h` offsets cancel out against DrawTextureCentered.
function doStepSpeechBubbleWork(Gear: TVisualGear, Steps: number): void {
  Gear.Timer = Gear.Timer > Steps ? Gear.Timer - Steps : 0
  const hog = Gear.Hedgehog?.Gear
  if (hog) {
    Gear.X = hwFloat2Float(hog.X) - Gear.Tag
    Gear.Y = hwFloat2Float(hog.Y) - cHHRadius
    Gear.Angle = 1 // ready for rendering
  }
  if (Gear.Timer === 0) {
    if (Gear.Hedgehog?.SpeechGear === Gear) Gear.Hedgehog.SpeechGear = null
    DeleteVisualGear(Gear)
  }
}

// uVisualGearsHandlers.pas doStepSpeechBubble: SpritesData[tail].Width - 37/29/19 + Radius
const speechTailTag = [0, 25 - 37, 45 - 29, 30 - 19]
function doStepSpeechBubble(Gear: TVisualGear, _Steps: number): void {
  const hh = Gear.Hedgehog
  if (!hh) {
    DeleteVisualGear(Gear)
    return
  }
  if (hh.SpeechGear) hh.SpeechGear.Timer = 0
  hh.SpeechGear = Gear
  if (hh.Gear) Gear.Tag = (speechTailTag[Gear.FrameTicks] ?? 0) + hh.Gear.Radius
  Gear.Timer = Math.max(Gear.Text.length * 150, 3000)
  Gear.doStep = doStepSpeechBubbleWork
}

// uGearsHedgehog.pas:566 / uGears.pas chHogSay: bubble of type 1 say, 2 think, 3 shout
export function AddSpeechBubble(hh: THedgehog, text: string, type: number): void {
  const g = AddVisualGear(0, 0, TVisualGearType.vgtSpeechBubble)
  if (!g) return
  g.Hedgehog = hh
  g.Text = text
  g.FrameTicks = type
}

// uVisualGearsHandlers.pas:737
function doStepSmokeTrace(Gear: TVisualGear, Steps: number): void {
  Gear.Timer += Steps
  if (Gear.Timer > 64) {
    if (Gear.State === 0) {
      DeleteVisualGear(Gear)
      return
    }
    Gear.State = Math.max(0, Gear.State - Math.trunc(Gear.Timer / 65))
    Gear.Timer %= 65
  }
  Gear.dX += vars.cWindSpeedf * Steps
  Gear.X += Gear.dX
}

// uVisualGearsHandlers.pas:359 doStepSmallDamage
function doStepSmallDamage(Gear: TVisualGear, Steps: number): void {
  Gear.Y -= 0.02 * Steps
  if (Gear.FrameTicks <= Steps) DeleteVisualGear(Gear)
  else Gear.FrameTicks -= Steps
}

// uVisualGearsHandlers.pas doStepLineTrail
function doStepLineTrail(Gear: TVisualGear, Steps: number): void {
  if (Gear.Timer <= Steps) DeleteVisualGear(Gear)
  else Gear.Timer -= Steps
}

const handlers: Partial<Record<TVisualGearType, TVisualGear["doStep"]>> = {
  [TVisualGearType.vgtSmoke]: doStepSmoke,
  [TVisualGearType.vgtHealthTag]: doStepHealthTag,
  [TVisualGearType.vgtSmallDamageTag]: doStepSmallDamage,
  [TVisualGearType.vgtSpeechBubble]: doStepSpeechBubble,
  [TVisualGearType.vgtExplosion]: doStepExplosion,
  [TVisualGearType.vgtBigExplosion]: doStepBigExplosion,
  [TVisualGearType.vgtExplPart]: doStepExpl,
  [TVisualGearType.vgtExplPart2]: doStepExpl,
  [TVisualGearType.vgtShell]: doStepShell,
  [TVisualGearType.vgtSplash]: doStepTimed,
  [TVisualGearType.vgtDroplet]: doStepDroplet,
  [TVisualGearType.vgtSmokeRing]: doStepSmokeRing,
  [TVisualGearType.vgtBulletHit]: doStepTimed,
  [TVisualGearType.vgtSmokeTrace]: doStepSmokeTrace,
  [TVisualGearType.vgtLineTrail]: doStepLineTrail,
  [TVisualGearType.vgtSmokeWhite]: doStepSmoke,
  [TVisualGearType.vgtFire]: doStepFire,
  [TVisualGearType.vgtBubble]: doStepBubble,
  [TVisualGearType.vgtSteam]: doStepSteam,
  [TVisualGearType.vgtDust]: doStepDust,
  [TVisualGearType.vgtFeather]: doStepFeather,
  [TVisualGearType.vgtEgg]: doStepFeather,
  [TVisualGearType.vgtNote]: doStepNote,
  [TVisualGearType.vgtNoPlaceWarn]: doStepNoPlaceWarn,
  [TVisualGearType.vgtStraightShot]: doStepStraightShot,
  [TVisualGearType.vgtCloud]: doStepCloud,
  [TVisualGearType.vgtFlake]: doStepFlake,
  [TVisualGearType.vgtBeeTrace]: doStepTimed,
  [TVisualGearType.vgtChunk]: doStepChunk,
  [TVisualGearType.vgtAmmo]: doStepAmmo,
}

// uVisualGearsList.pas:61 per-kind defaults
function initKind(g: TVisualGear): void {
  initParticle(g)
  if (g.Kind === TVisualGearType.vgtSmoke) {
    g.Scale = 1
    g.dX = 0.0002 * (visualRandom(45) + 10)
    g.dY = 0.0002 * (visualRandom(45) + 10)
    if (visualRandom(2) === 0) g.dX = -g.dX
    g.Frame = 7 - visualRandom(2)
    g.FrameTicks = cExplFrameTicks * 2
  } else if (g.Kind === TVisualGearType.vgtSmokeTrace) {
    g.X -= 16
    g.Y -= 16
    g.State = 8
  } else if (g.Kind === TVisualGearType.vgtSmallDamageTag) {
    g.FrameTicks = 1100
  } else if (g.Kind === TVisualGearType.vgtHealthTag) {
    g.Timer = 1500
    g.dY = -0.08
  }
}

// uVisualGearsList.pas:119 layers: 1 smoke, 2 explosion, 3 health tag
const layerOf: Partial<Record<TVisualGearType, number>> = {
  [TVisualGearType.vgtSmoke]: 1,
  [TVisualGearType.vgtSmokeTrace]: 1,
  [TVisualGearType.vgtLineTrail]: 1,
  [TVisualGearType.vgtExplosion]: 2,
  [TVisualGearType.vgtBigExplosion]: 2,
  [TVisualGearType.vgtExplPart]: 2,
  [TVisualGearType.vgtExplPart2]: 2,
  [TVisualGearType.vgtShell]: 2,
  [TVisualGearType.vgtSmokeRing]: 2,
  [TVisualGearType.vgtBulletHit]: 2,
  [TVisualGearType.vgtSplash]: 1,
  [TVisualGearType.vgtDroplet]: 1,
  [TVisualGearType.vgtHealthTag]: 3,
  [TVisualGearType.vgtSmallDamageTag]: 3,
  [TVisualGearType.vgtSpeechBubble]: 3,
  [TVisualGearType.vgtSmokeWhite]: 1,
  [TVisualGearType.vgtDust]: 1,
  [TVisualGearType.vgtFeather]: 3,
  [TVisualGearType.vgtEgg]: 2,
  [TVisualGearType.vgtNote]: 2,
  [TVisualGearType.vgtFire]: 1,
  [TVisualGearType.vgtBubble]: 1,
  [TVisualGearType.vgtSteam]: 2,
  [TVisualGearType.vgtNoPlaceWarn]: 6,
  [TVisualGearType.vgtChunk]: 3,
  [TVisualGearType.vgtAmmo]: 2,
  [TVisualGearType.vgtBeeTrace]: 2,
  [TVisualGearType.vgtStraightShot]: 3,
}

const traceKinds = new Set<TVisualGearType>([
  TVisualGearType.vgtBeeTrace,
  TVisualGearType.vgtSmokeTrace,
  TVisualGearType.vgtEvilTrace,
])

// uVisualGearsList.pas:41,61. Returns null for kinds that are not ported yet.
export function AddVisualGear(
  X: number,
  Y: number,
  vgKind: TVisualGearType,
  State = 0,
): TVisualGear | null {
  const Kind =
    traceKinds.has(vgKind) && CheckCoordInWater(X, Y) ? TVisualGearType.vgtBubble : vgKind
  const doStep = handlers[Kind]
  if (!doStep) return null
  const gear: TVisualGear = {
    uid: ++VGCounter,
    Kind,
    X,
    Y,
    dX: 0,
    dY: 0,
    Frame: 0,
    FrameTicks: 0,
    State,
    Timer: 0,
    Scale: 1,
    Angle: 0,
    dAngle: 0,
    tdX: 0,
    tdY: 0,
    Tag: 0,
    Tint: 0xff_ff_ff_ff,
    Alpha: 1,
    Hedgehog: null,
    Text: "",
    Layer: layerOf[Kind] ?? 0,
    doStep,
  }
  initKind(gear)
  layerParticle(gear)
  VisualGears.push(gear)
  return gear
}

// uVisualGearsList.pas:448
export function DeleteVisualGear(Gear: TVisualGear): void {
  const i = VisualGears.indexOf(Gear)
  if (i >= 0) VisualGears.splice(i, 1)
}

// uVisualGears.pas ProcessVisualGears: layers in order, list order inside a layer
export function ProcessVisualGears(Steps: number): void {
  if (Steps === 0) return
  for (let layer = 0; layer <= 6; layer++)
    for (const g of [...VisualGears]) if (g.Layer === layer) g.doStep(g, Steps) // NOSONAR
}

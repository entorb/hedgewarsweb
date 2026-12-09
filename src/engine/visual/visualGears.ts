// Port of uVisualGearsList.pas / uVisualGearsHandlers.pas (subset: vgtExplosion, vgtSmoke, vgtLineTrail,
// vgtSmokeTrace, vgtHealthTag). Render-only and unsynced: randomness only via visualRandom, never GetRandom.

import { CheckCoordInWater } from "../collisions.ts"
import { visualRandom } from "../events.ts"
import type { TGear } from "../gears/gear.ts"
import { landState } from "../land/land.ts"
import { TVisualGearType } from "../types.ts"
import { vars } from "../variables.ts"
import {
  doStepBubble,
  doStepCloud,
  doStepDust,
  doStepFire,
  doStepFlake,
  doStepNoPlaceWarn,
  doStepSteam,
  doStepStraightShot,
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
  Hedgehog: TGear["Hedgehog"] | null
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

// uVisualGearsHandlers.pas:754
function doStepExplosionWork(Gear: TVisualGear, Steps: number): void {
  Gear.Timer += Steps
  if (Gear.Timer > 75) {
    Gear.State += Math.trunc(Gear.Timer / 76)
    Gear.Timer %= 76
    if (Gear.State > 5) DeleteVisualGear(Gear)
  }
}

// uVisualGearsHandlers.pas:767
// shortcut: vgtFire / vgtExplPart / vgtExplPart2 particles not ported yet, add with the full visual gear set
function doStepExplosion(Gear: TVisualGear, Steps: number): void {
  Gear.doStep = doStepExplosionWork
  if (Steps > 1) Gear.doStep(Gear, Steps - 1)
}

// uVisualGearsHandlers.pas doStepLineTrail
function doStepLineTrail(Gear: TVisualGear, Steps: number): void {
  if (Gear.Timer <= Steps) DeleteVisualGear(Gear)
  else Gear.Timer -= Steps
}

const handlers: Partial<Record<TVisualGearType, TVisualGear["doStep"]>> = {
  [TVisualGearType.vgtSmoke]: doStepSmoke,
  [TVisualGearType.vgtHealthTag]: doStepHealthTag,
  [TVisualGearType.vgtExplosion]: doStepExplosion,
  [TVisualGearType.vgtSmokeTrace]: doStepSmokeTrace,
  [TVisualGearType.vgtLineTrail]: doStepLineTrail,
  [TVisualGearType.vgtSmokeWhite]: doStepSmoke,
  [TVisualGearType.vgtFire]: doStepFire,
  [TVisualGearType.vgtBubble]: doStepBubble,
  [TVisualGearType.vgtSteam]: doStepSteam,
  [TVisualGearType.vgtDust]: doStepDust,
  [TVisualGearType.vgtNoPlaceWarn]: doStepNoPlaceWarn,
  [TVisualGearType.vgtStraightShot]: doStepStraightShot,
  [TVisualGearType.vgtCloud]: doStepCloud,
  [TVisualGearType.vgtFlake]: doStepFlake,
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
  [TVisualGearType.vgtHealthTag]: 3,
  [TVisualGearType.vgtSmokeWhite]: 1,
  [TVisualGearType.vgtDust]: 1,
  [TVisualGearType.vgtFire]: 1,
  [TVisualGearType.vgtBubble]: 1,
  [TVisualGearType.vgtSteam]: 2,
  [TVisualGearType.vgtNoPlaceWarn]: 6,
  [TVisualGearType.vgtStraightShot]: 3,
}

const traceKinds = new Set([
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
    Hedgehog: null,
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

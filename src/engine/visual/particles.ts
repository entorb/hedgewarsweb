// Ports of uVisualGearsHandlers.pas particle handlers + uVisualGearsList.pas defaults for
// vgtBubble/Steam/Dust/SmokeWhite/Fire/NoPlaceWarn/Cloud/Flake. Render-only, unsynced (visualRandom).
// shortcut: Sudden Death flake/cloud variants (SDFlake, SDClouds, SD vob values), "L" wind sprites and
// ExplPart/ExplPart2/Splash/Droplet kinds are not ported; screen borders assume a 1280 px screen.

import { CheckCoordInWater } from "../collisions.ts"
import { gsttmpFlag } from "../consts.ts"
import { visualRandom } from "../events.ts"
import { landState } from "../land/land.ts"
import { themeState } from "../land/theme.ts"
import { TVisualGearType } from "../types.ts"
import { vars } from "../variables.ts"
import {
  AddVisualGear,
  cExplFrameTicks,
  DeleteVisualGear,
  type TVisualGear,
} from "./visualGears.ts"

const cDrownSpeedf = 0.06
const K = 0.000_003_865_470_5 // uVisualGearsList.pas flake/bubble dX scale
const randMargin = 50

// uVariables.pas initScreenSpaceVars: cMinZoomLevel (3.5) * cScreenWidth beyond the land
const cScreenWidth = 1280
export const cLeftScreenBorder = (): number => Math.round(-3.5 * cScreenWidth)
export const cRightScreenBorder = (): number =>
  Math.round(3.5 * cScreenWidth + landState.LAND_WIDTH)
const cScreenSpace = (): number => cRightScreenBorder() - cLeftScreenBorder()

const sign = (n: number): number => (n > 0 ? 1 : -1)

// uVisualGearsHandlers.pas:314
export function doStepFire(Gear: TVisualGear, Step: number): void {
  let Steps = Step
  Gear.X += Gear.dX * Steps
  Gear.Y += Gear.dY * Steps
  if ((Gear.State & gsttmpFlag) === 0) {
    Gear.dY += vars.cGravityf * Steps
    if (vars.GameTicks % 200 < Steps + 1) {
      const vgt = AddVisualGear(Math.round(Gear.X), Math.round(Gear.Y), TVisualGearType.vgtFire)
      if (vgt) {
        vgt.dX = 0
        vgt.dY = 0
        vgt.State = gsttmpFlag
      }
    }
  } else {
    Steps += Steps
  }
  if (Gear.FrameTicks <= Steps) DeleteVisualGear(Gear)
  else Gear.FrameTicks -= Steps
}

// uVisualGearsHandlers.pas:948 (dynamite fuse sparks; State = sprite)
export function doStepStraightShot(Gear: TVisualGear, Steps: number): void {
  Gear.X += Gear.dX * Steps
  Gear.Y -= Gear.dY * Steps
  Gear.dY += Gear.tdY * Steps
  Gear.dX += Gear.tdX * Steps
  if (Gear.FrameTicks <= Steps) {
    DeleteVisualGear(Gear)
    return
  }
  Gear.FrameTicks -= Steps
  if (Gear.FrameTicks < 501 && Gear.FrameTicks % 5 === 0)
    Gear.Tint =
      ((Gear.Tint & 0xff_ff_ff_00) | Math.trunc(((Gear.Tint & 0xff) * Gear.FrameTicks) / 500)) >>> 0
}

// uVisualGearsHandlers.pas:370
export function doStepBubble(Gear: TVisualGear, Steps: number): void {
  Gear.X += Gear.dX * Steps
  Gear.Y += Gear.dY * Steps - cDrownSpeedf * Steps
  Gear.dX /= 1.001 * Steps
  Gear.dY /= 1.001 * Steps
  if (Gear.FrameTicks <= Steps || !CheckCoordInWater(Math.round(Gear.X), Math.round(Gear.Y)))
    DeleteVisualGear(Gear)
  else Gear.FrameTicks -= Steps
}

// uVisualGearsHandlers.pas:385
export function doStepSteam(Gear: TVisualGear, Steps: number): void {
  const w = vars.cWindSpeedf
  if ((w > 0 && landState.leftX > Gear.X) || (w < 0 && landState.rightX < Gear.X))
    Gear.X += (w * 100 + Gear.dX) * Steps
  Gear.Y -= cDrownSpeedf * Steps
  if (Gear.FrameTicks > Steps) {
    Gear.FrameTicks -= Steps
  } else if (Gear.Frame === 0) {
    DeleteVisualGear(Gear)
  } else {
    if (visualRandom(2) === 0) Gear.Frame--
    Gear.FrameTicks = cExplFrameTicks
  }
}

// uVisualGearsHandlers.pas:437
export function doStepDust(Gear: TVisualGear, Steps: number): void {
  Gear.X += (vars.cWindSpeedf + vars.cWindSpeedf * 0.03 * Steps + Gear.dX) * Steps
  Gear.Y -= Gear.dY * Steps
  Gear.dX -= Gear.dX * 0.005 * Steps
  Gear.dY -= cDrownSpeedf * 0.001 * Steps
  if (Gear.FrameTicks > Steps) {
    Gear.FrameTicks -= Steps
  } else if (Gear.Frame === 0) {
    DeleteVisualGear(Gear)
  } else {
    Gear.Frame--
    Gear.FrameTicks = cExplFrameTicks
  }
}

// uVisualGearsHandlers.pas:967 (Tint is RGBA: alpha fades with the remaining time)
export function doStepNoPlaceWarn(Gear: TVisualGear, Steps: number): void {
  if (Gear.FrameTicks <= Steps) {
    DeleteVisualGear(Gear)
    return
  }
  Gear.FrameTicks -= Steps
  const base = Math.trunc(Gear.FrameTicks / 256) % 2 === 0 ? 0xff_40_00_00 : 0xff_00_00_00
  Gear.Tint = ((base & ~0xff) | Math.trunc((255 * Gear.FrameTicks) / 3000)) >>> 0
}

// uVisualGearsHandlers.pas:221
export function doStepCloud(Gear: TVisualGear, Steps: number): void {
  Gear.X += vars.cWindSpeedf * 750 * Gear.dX * Gear.Scale * Steps
  const s = (vars.GameTicks + Gear.Timer) % 4096
  let t = 8 * Gear.Scale * Math.sin((Math.PI * (s % 2048)) / 2048)
  if (s < 2048) t = -t
  Gear.Y = landState.LAND_HEIGHT - 1184 + (Gear.Timer % 8) + t
  if (Math.round(Gear.X) < cLeftScreenBorder()) Gear.X += cScreenSpace()
  else if (Math.round(Gear.X) > cRightScreenBorder()) Gear.X -= cScreenSpace()
}

// decay of the explosion push (tdX/tdY) back to 0
function decayPush(v: number, Steps: number): number {
  const n = v - 0.005 * Steps * sign(v)
  return sign(n) === sign(v) ? n : 0
}

// respawn rules once a flake left the screen area; Pascal: moved => new angle/speed
function respawnFlake(Gear: TVisualGear): void {
  let moved = false
  if (Math.round(Gear.X) < cLeftScreenBorder()) {
    Gear.X += cScreenSpace()
    moved = true
  } else if (Math.round(Gear.X) > cRightScreenBorder()) {
    Gear.X -= cScreenSpace()
    moved = true
  }
  const rising = vars.cGravityf * themeState.vobFallSpeed < 0
  const margin = Gear.Layer === 2 ? 400 : 200
  const H = landState.LAND_HEIGHT
  const outside = rising
    ? Math.round(Gear.Y) < H - 1024 - margin - randMargin
    : Math.round(Gear.Y) - margin + randMargin > H
  if (outside) {
    Gear.X = cLeftScreenBorder() + visualRandom(cScreenSpace())
    Gear.Y += (rising ? 1 : -1) * (1024 + margin + visualRandom(50))
    moved = true
  }
  if (moved) {
    Gear.Angle = visualRandom(360)
    Gear.dX = K * visualRandom(10_000) * (visualRandom(2) === 0 ? -1 : 1)
    Gear.dY = 0.000_003_506_096 * visualRandom(7000)
  }
  Gear.Timer = 0
  Gear.tdX = 0
  Gear.tdY = 0
}

// uVisualGearsHandlers.pas:80
export function doStepFlake(Gear: TVisualGear, Steps: number): void {
  const t = themeState
  if (t.vobCount === 0) return
  Gear.X += (vars.cWindSpeedf * 400 + Gear.dX + Gear.tdX) * Steps * Gear.Scale
  Gear.Y += (Gear.dY + Gear.tdY + vars.cGravityf * t.vobFallSpeed) * Steps * Gear.Scale
  if (t.vobFrameTicks > 0) {
    Gear.FrameTicks += Steps
    if (Gear.FrameTicks > t.vobFrameTicks) {
      Gear.FrameTicks -= t.vobFrameTicks
      Gear.Frame++
      if (Gear.Frame === t.vobFramesCount) Gear.Frame = 0
    }
  }
  Gear.Angle += Gear.dAngle * Steps
  if (Gear.Angle > 360) Gear.Angle -= 360
  else if (Gear.Angle < -360) Gear.Angle += 360
  const inArea =
    Math.round(Gear.X) >= cLeftScreenBorder() &&
    Math.round(Gear.X) <= cRightScreenBorder() &&
    Math.round(Gear.Y) - 250 <= landState.LAND_HEIGHT
  if (inArea && Gear.Timer > 0 && Gear.Timer - Steps > 0) {
    Gear.tdX = decayPush(Gear.tdX, Steps)
    Gear.tdY = decayPush(Gear.tdY, Steps)
    Gear.Timer -= Steps
  } else {
    respawnFlake(Gear)
  }
}

const r = visualRandom
const randSign = (): number => (r(2) === 0 ? -1 : 1)

// uVisualGearsList.pas:97-235 per-kind defaults
const initKinds: Partial<Record<TVisualGearType, (g: TVisualGear) => void>> = {
  [TVisualGearType.vgtFlake]: (g) => {
    const t = themeState
    g.Scale = 1
    if (t.vobFrameTicks > 0) g.FrameTicks = r(t.vobFrameTicks)
    g.Frame = r(t.vobFramesCount)
    g.Angle = r(360)
    g.dX = K * r(10_000) * randSign()
    g.dY = 0.000_003_506_096 * r(7000)
    g.dAngle = ((r(2) * 2 - 1) * (t.vobVelocity + r(t.vobVelocity))) / 1000
  },
  [TVisualGearType.vgtCloud]: (g) => {
    g.Frame = r(4)
    g.dX = 0.5 + 0.1 * r(5)
    g.Timer = r(4096)
  },
  [TVisualGearType.vgtFire]: (g) => {
    const a = (r(1024) * Math.PI) / 2048
    const sp = 0.001 * (r(85) + 95)
    g.dX = Math.sin(a) * sp * randSign()
    g.dY = Math.cos(a) * sp * randSign()
    g.FrameTicks = 650 + r(250)
    g.Frame = r(8)
  },
  [TVisualGearType.vgtBubble]: (g) => {
    g.dX = K * r(10_000) * randSign()
    g.FrameTicks = 250 + r(1751)
    g.Frame = r(5)
  },
  [TVisualGearType.vgtSteam]: (g) => {
    g.dX = K * r(10_000) * randSign()
    g.dY = 0.001 * (r(85) + 95)
    g.Frame = 7 - r(3)
    g.FrameTicks = cExplFrameTicks * 2
  },
  [TVisualGearType.vgtSmokeWhite]: (g) => {
    g.dX = 0.0002 * (r(45) + 10) * randSign()
    g.dY = 0.0002 * (r(45) + 10)
    g.Frame = 7 - r(2)
    g.FrameTicks = cExplFrameTicks * 2
  },
  [TVisualGearType.vgtDust]: (g) => {
    g.dX = 0.005 * (r(15) + 10) * randSign()
    g.dY = 0.001 * (r(40) + 20)
    g.Tag = randSign()
    g.Frame = 7 - r(2)
    g.FrameTicks = r(20) + 15
  },
  // uGearsRender.pas:1517 dynamite spark values (the generic StraightShot defaults are never used)
  [TVisualGearType.vgtStraightShot]: (g) => {
    g.Tint = 0xff_cc_00_ff
    g.Angle = r(360)
    g.dX = 0.0005 * r(200) * randSign()
    g.dY = 0.0005 * r(200) * randSign()
    g.FrameTicks = 100 + r(300)
    g.Scale = 0.1 + 1 / (r(3) + 3)
  },
  [TVisualGearType.vgtNoPlaceWarn]: (g) => {
    g.FrameTicks = 2000
    g.Tint = 0xff_00_00_ff
  },
}

export const initParticle = (g: TVisualGear): void => initKinds[g.Kind]?.(g)

// uVisualGearsList.pas:345 flake layer/scale: 33% far back, 22% mid, 30% behind land, 7% in front, 7% close
function layerFlake(g: TVisualGear): void {
  const flat = themeState.cFlattenFlakes
  const [scale, layer] = ((): [number, number] => {
    if (r(3) === 0) return [0.5, 0]
    if (r(3) === 0) return [0.8, 4]
    if (r(3) !== 0) return [1, 5]
    if (flat) return [0.5, 0]
    return r(2) === 0 ? [1, 6] : [1.5, 2]
  })()
  g.Scale = scale
  g.Layer = layer
}

// uVisualGearsList.pas:376
function layerCloud(g: TVisualGear): void {
  if (themeState.cFlattenClouds) g.Layer = 5
  else if (r(3) === 0) [g.Scale, g.Layer] = [0.25, 0]
  else if (r(2) === 0) g.Layer = 5
  else [g.Scale, g.Layer] = [0.4, 4]
}

export function layerParticle(g: TVisualGear): void {
  if (g.Kind === TVisualGearType.vgtFlake) layerFlake(g)
  else if (g.Kind === TVisualGearType.vgtCloud) layerCloud(g)
}

// uVisualGears.pas:460 AddClouds / AddFlakes (called once the land and theme are known)
export function addBackgroundVisuals(): void {
  const H = landState.LAND_HEIGHT
  const space = cScreenSpace()
  const clouds = Math.trunc((themeState.cCloudsNumber * space) / 4096)
  for (let i = 0; i < clouds; i++)
    AddVisualGear(
      cLeftScreenBorder() + i * Math.trunc(space / (clouds + 1)),
      H - 1184,
      TVisualGearType.vgtCloud,
    )
  let n = Math.trunc((themeState.vobCount * space) / 4096)
  if (!landState.hasBorder && themeState.cSnow) n = Math.trunc(n / 3)
  for (let i = 0; i < n; i++)
    AddVisualGear(
      cLeftScreenBorder() + visualRandom(space),
      visualRandom(1024 + 200) - 100 + H,
      TVisualGearType.vgtFlake,
    )
}

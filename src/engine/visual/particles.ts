// Ports of uVisualGearsHandlers.pas particle handlers + uVisualGearsList.pas defaults for
// vgtBubble/Steam/Dust/SmokeWhite/Fire/NoPlaceWarn/Cloud/Flake. Render-only, unsynced (visualRandom).
// shortcut: "L" wind sprites and screen borders assume a 1280 px screen.

import { CheckCoordInWater } from "../collisions.ts"
import { cHHRadius, cMaxAngle, gsttmpFlag } from "../consts.ts"
import { PlaySound, ShakeCamera, visualRandom } from "../events.ts"
import { landState } from "../land/land.ts"
import { themeState } from "../land/theme.ts"
import { TSound, TVisualGearType } from "../types.ts"
import { vars } from "../variables.ts"
import {
  AddVisualGear,
  cExplFrameTicks,
  DeleteVisualGear,
  type TVisualGear,
  VisualGears,
} from "./visualGears.ts"

const cDrownSpeedf = 0.06
// uVisualGearsList.pas flake/bubble dX scale
const K = 0.000_003_865_470_5 // NOSONAR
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

// uVisualGearsHandlers.pas:496 (Egg shares it, plus a fade through the Tint alpha byte, :292)
export function doStepFeather(Gear: TVisualGear, Steps: number): void {
  Gear.X += Gear.dX * Steps
  Gear.Y += Gear.dY * Steps
  Gear.dY += vars.cGravityf * Steps
  Gear.Angle = Math.round(Gear.Angle + Steps) % cMaxAngle
  if (Gear.FrameTicks <= Steps) {
    DeleteVisualGear(Gear)
    return
  }
  Gear.FrameTicks -= Steps
  if (Gear.Kind === TVisualGearType.vgtEgg && Gear.FrameTicks < 0xff)
    Gear.Tint = ((Gear.Tint & 0xff_ff_ff_00) | Gear.FrameTicks) >>> 0
}

// uVisualGearsHandlers.pas:262
export function doStepNote(Gear: TVisualGear, Steps: number): void {
  Gear.X += Gear.dX * Steps
  Gear.Y += Gear.dY * Steps
  Gear.dY += (vars.cGravityf * Steps) / 2
  Gear.Angle += ((Gear.Frame + 1) * Steps) / 10
  while (Gear.Angle > cMaxAngle) Gear.Angle -= cMaxAngle
  if (Gear.FrameTicks <= Steps) DeleteVisualGear(Gear)
  else Gear.FrameTicks -= Steps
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
  const rising = vars.cGravityf * flakeParams().fall < 0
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
    Gear.dY = 0.000_003_506_096 * visualRandom(7000) // NOSONAR
  }
  Gear.Timer = 0
  Gear.tdX = 0
  Gear.tdY = 0
}

// vob* theme values, the vobSD* set once Sudden Death damage is active
function flakeParams(): {
  count: number
  frames: number
  ticks: number
  velocity: number
  fall: number
} {
  const t = themeState
  return vars.SuddenDeathDmg
    ? {
        count: t.vobSDCount,
        frames: t.vobSDFramesCount,
        ticks: t.vobSDFrameTicks,
        velocity: t.vobSDVelocity,
        fall: t.vobSDFallSpeed,
      }
    : {
        count: t.vobCount,
        frames: t.vobFramesCount,
        ticks: t.vobFrameTicks,
        velocity: t.vobVelocity,
        fall: t.vobFallSpeed,
      }
}

// uVisualGearsHandlers.pas:80
export function doStepFlake(Gear: TVisualGear, Steps: number): void {
  const t = flakeParams()
  if (t.count === 0) return
  Gear.X += (vars.cWindSpeedf * 400 + Gear.dX + Gear.tdX) * Steps * Gear.Scale
  Gear.Y += (Gear.dY + Gear.tdY + vars.cGravityf * t.fall) * Steps * Gear.Scale
  if (t.ticks > 0) {
    Gear.FrameTicks += Steps
    if (Gear.FrameTicks > t.ticks) {
      Gear.FrameTicks -= t.ticks
      Gear.Frame++
      if (Gear.Frame === t.frames) Gear.Frame = 0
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

// uVisualGearsList.pas:163,262 (Egg and Feather share the same defaults)
function initFeather(g: TVisualGear): void {
  const a = (r(1024) * Math.PI) / 2048
  const sp = 0.001 * (r(85) + 95)
  g.dX = Math.sin(a) * sp * randSign()
  g.dY = Math.cos(a) * sp * randSign()
  g.Frame = 7 - r(3)
  g.FrameTicks = cExplFrameTicks
}

// uVisualGearsList.pas:97-235 per-kind defaults
const initKinds: Partial<Record<TVisualGearType, (g: TVisualGear) => void>> = {
  [TVisualGearType.vgtFlake]: (g) => {
    const t = flakeParams()
    g.Scale = 1
    if (t.ticks > 0) g.FrameTicks = r(t.ticks)
    g.Frame = r(t.frames)
    g.Angle = r(360)
    g.dX = K * r(10_000) * randSign()
    g.dY = 0.000_003_506_096 * r(7000) // NOSONAR
    g.dAngle = ((r(2) * 2 - 1) * (t.velocity + r(t.velocity))) / 1000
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
  [TVisualGearType.vgtExplPart]: initExplPart,
  [TVisualGearType.vgtExplPart2]: initExplPart,
  [TVisualGearType.vgtShell]: (g) => {
    g.FrameTicks = 500
  },
  [TVisualGearType.vgtSplash]: (g) => {
    g.FrameTicks = 740
    g.Frame = 19
    g.Scale = 0.75
    g.Timer = 1
  },
  [TVisualGearType.vgtDroplet]: (g) => {
    // uVisualGearsList.pas:234 speed 0.098..0.218, angle 129..1919 of 4096, halved dX = eliptic shape
    const speed = 0.001 * (98 + r(121))
    const a = ((129 + r(1791)) * Math.PI) / 2048
    g.dY = -speed * Math.sin(a)
    g.dX = (speed * Math.cos(a)) / 2
    g.FrameTicks = 250 + r(1751)
    g.Frame = r(3)
  },
  [TVisualGearType.vgtSmokeRing]: (g) => {
    g.FrameTicks = 600
    g.Scale = 0.6
    g.Alpha = 1
    g.Angle = r(360)
  },
  [TVisualGearType.vgtBigExplosion]: (g) => {
    g.Angle = r(360)
  },
  [TVisualGearType.vgtBulletHit]: (g) => {
    g.FrameTicks = 350
    g.Frame = 7
  },
  [TVisualGearType.vgtBeeTrace]: (g) => {
    g.FrameTicks = 1000
    g.Frame = r(16)
  },
  [TVisualGearType.vgtChunk]: (g) => {
    const a = (r(1024) * Math.PI) / 2048
    const sp = 0.001 * (r(85) + 47)
    g.Frame = r(4)
    g.dX = Math.sin(a) * sp * randSign()
    g.dY = Math.cos(a) * sp * -2
  },
  [TVisualGearType.vgtFeather]: initFeather,
  [TVisualGearType.vgtEgg]: initFeather,
  [TVisualGearType.vgtNote]: (g) => {
    g.dX = 0.005 * (r(15) + 10) * randSign()
    g.dY = -0.001 * (r(40) + 20)
    g.Frame = r(4)
    g.FrameTicks = r(2000) + 1500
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

// uVisualGearsList.pas:136 (cos/sin of a 1024-step quarter turn)
function initExplPart(g: TVisualGear): void {
  const a = (r(1024) * Math.PI) / 2048
  const sp = 0.001 * (r(95) + 70)
  g.dX = Math.sin(a) * sp * randSign()
  g.dY = Math.cos(a) * sp * randSign()
  g.FrameTicks = 650 + r(250)
  g.Frame = 1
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
  addFlakes(themeState.vobCount)
}

function addFlakes(count: number): void {
  const space = cScreenSpace()
  let n = Math.trunc((count * space) / 4096)
  if (!landState.hasBorder && themeState.cSnow) n = Math.trunc(n / 3)
  for (let i = 0; i < n; i++)
    AddVisualGear(
      cLeftScreenBorder() + visualRandom(space),
      visualRandom(1024 + 200) - 100 + landState.LAND_HEIGHT,
      TVisualGearType.vgtFlake,
    )
}

function removeVisuals(kind: TVisualGearType): void {
  for (const g of VisualGears.filter((v) => v.Kind === kind)) DeleteVisualGear(g)
}

// uVisualGears.pas:471 (the original re-adds the clouds inside its 7-layer loop: 7x as many)
export function ChangeToSDClouds(): void {
  const t = themeState
  if (t.cCloudsNumber === t.cSDCloudsNumber) return
  removeVisuals(TVisualGearType.vgtCloud)
  const space = cScreenSpace()
  for (let layer = 0; layer <= 6; layer++)
    for (let j = 0; j < t.cSDCloudsNumber; j++)
      AddVisualGear(
        cLeftScreenBorder() + j * Math.trunc(space / (t.cSDCloudsNumber + 1)),
        landState.LAND_HEIGHT - 1184,
        TVisualGearType.vgtCloud,
      )
}

// uVisualGears.pas:505; call after SuddenDeathDmg is set
export function ChangeToSDFlakes(): void {
  const t = themeState
  if (
    t.vobCount === t.vobSDCount &&
    t.vobFrameTicks === t.vobSDFrameTicks &&
    t.vobFramesCount === t.vobSDFramesCount &&
    t.vobVelocity === t.vobSDVelocity &&
    t.vobFallSpeed === t.vobSDFallSpeed
  )
    return
  removeVisuals(TVisualGearType.vgtFlake)
  addFlakes(t.vobSDCount)
}

// uVisualGearsHandlers.pas:242
export function doStepExpl(Gear: TVisualGear, Steps: number): void {
  const s = Math.min(Steps, cExplFrameTicks)
  Gear.X += Gear.dX * s
  Gear.Y += Gear.dY * s
  if (Gear.FrameTicks > Steps) {
    Gear.FrameTicks -= Steps
  } else if (Gear.Frame === 0) {
    DeleteVisualGear(Gear)
  } else {
    Gear.Frame--
    Gear.FrameTicks = cExplFrameTicks
  }
}

// uVisualGearsHandlers.pas:344 (casing, spun by gravity)
export function doStepShell(Gear: TVisualGear, Steps: number): void {
  Gear.X += Gear.dX * Steps
  Gear.Y += Gear.dY * Steps
  Gear.dY += vars.cGravityf * Steps
  Gear.Angle = Math.round(Gear.Angle + Steps) % cMaxAngle
  doStepTimed(Gear, Steps)
}

// uVisualGearsHandlers.pas:457 splash, :860 bullet hit: plain countdown
export function doStepTimed(Gear: TVisualGear, Steps: number): void {
  if (Gear.FrameTicks <= Steps) DeleteVisualGear(Gear)
  else Gear.FrameTicks -= Steps
}

// uVisualGearsHandlers.pas:466
export function doStepDroplet(Gear: TVisualGear, Steps: number): void {
  Gear.X += Gear.dX * Steps
  Gear.Y += Gear.dY * Steps
  Gear.dY += vars.cGravityf * Steps
  if (CheckCoordInWater(Math.round(Gear.X), Math.round(Gear.Y))) {
    DeleteVisualGear(Gear)
    PlaySound((TSound.sndDroplet1 + visualRandom(3)) as TSound)
  }
}

// uVisualGearsHandlers.pas:842 land debris: ballistic, spinning, splashes into water
export function doStepChunk(Gear: TVisualGear, Steps: number): void {
  Gear.X += Gear.dX * Steps
  Gear.Y += Gear.dY * Steps
  Gear.dY += vars.cGravityf * Steps
  Gear.Angle = Math.round(Gear.Angle + Steps) % cMaxAngle
  if (CheckCoordInWater(Math.round(Gear.X), Math.round(Gear.Y))) {
    AddVisualGear(Math.round(Gear.X), Math.round(Gear.Y), TVisualGearType.vgtDroplet)
    DeleteVisualGear(Gear)
  }
}

// uVisualGearsHandlers.pas:405 floating ammo icon after a crate pickup: rises, grows, fades
export function doStepAmmo(Gear: TVisualGear, Steps: number): void {
  Gear.Y -= 0.06 * Steps // cDrownSpeedf
  Gear.Scale += 0.0025 * Steps
  Gear.Alpha -= 0.0015 * Steps
  if (Gear.Alpha < 0) DeleteVisualGear(Gear)
}

// uVisualGears.pas:87 blasts push the snow/ash flakes away
export function KickFlakes(Radius: number, X: number, Y: number): void {
  const count = flakeParams().count
  if (count === 0 || count > 200) return
  for (const g of VisualGears) {
    if (g.Kind !== TVisualGearType.vgtFlake || g.Layer < 2 || g.Layer === 3) continue
    const dmg = Math.min(
      101,
      Radius +
        Math.trunc(cHHRadius / 2) -
        Math.trunc((Math.abs(Math.round(g.X) - X) + Math.abs(Math.round(g.Y) - Y)) / 5),
    )
    if (dmg <= 1) continue
    g.tdX = (0.02 * dmg + 0.01) * (g.X - X < 0 ? -1 : 1)
    g.tdY = (0.02 * dmg + 0.01) * (g.Y - Y < 0 ? -1 : 1)
    g.Timer = 200
  }
}

// uVisualGearsHandlers.pas:481
export function doStepSmokeRing(Gear: TVisualGear, Steps: number): void {
  Gear.Timer += Steps
  if (Gear.Timer >= Gear.FrameTicks) {
    DeleteVisualGear(Gear)
    return
  }
  Gear.Scale = 1.25 * (1 - 2 ** ((-10 * Gear.Timer) / Gear.FrameTicks)) + 0.4
  Gear.Alpha = Math.max(0, 1 - (Gear.Timer / 350) ** 4)
}

// uVisualGearsHandlers.pas:754
export function doStepExplosionWork(Gear: TVisualGear, Steps: number): void {
  Gear.Timer += Steps
  if (Gear.Timer > 75) {
    Gear.State += Math.trunc(Gear.Timer / 76)
    Gear.Timer %= 76
    if (Gear.State > 5) DeleteVisualGear(Gear)
  }
}

// uVisualGearsHandlers.pas:767,807 embers of Explosion (32 fire, 9+9 parts) / BigExplosion (47, 16+16, ring)
function spawnExplosionParticles(Gear: TVisualGear, fires: number, parts: number): void {
  const gX = Math.round(Gear.X)
  const gY = Math.round(Gear.Y)
  for (let i = 0; i < fires; i++) {
    const vg = AddVisualGear(gX, gY, TVisualGearType.vgtFire)
    if (vg) {
      vg.State = gsttmpFlag
      vg.FrameTicks += vg.FrameTicks
    }
  }
  for (let i = 0; i < parts; i++) AddVisualGear(gX, gY, TVisualGearType.vgtExplPart)
  for (let i = 0; i < parts; i++) AddVisualGear(gX, gY, TVisualGearType.vgtExplPart2)
}

export function doStepExplosion(Gear: TVisualGear, Steps: number): void {
  spawnExplosionParticles(Gear, 32, 9)
  Gear.doStep = doStepExplosionWork
  if (Steps > 1) Gear.doStep(Gear, Steps - 1)
}

// uVisualGearsHandlers.pas:792
// mobile rumble (performRumble) skipped: no vibration API use on the web
function doStepBigExplosionWork(Gear: TVisualGear, Steps: number): void {
  Gear.Timer += Steps
  if ((Gear.Timer & 5) === 0) ShakeCamera(Math.max(1, 13 - Math.trunc((Gear.Timer * 15) / 250)))
  if (Gear.Timer > 250) DeleteVisualGear(Gear)
}

export function doStepBigExplosion(Gear: TVisualGear, Steps: number): void {
  AddVisualGear(Math.round(Gear.X), Math.round(Gear.Y), TVisualGearType.vgtSmokeRing)
  spawnExplosionParticles(Gear, 47, 16)
  Gear.doStep = doStepBigExplosionWork
  if (Steps > 1) Gear.doStep(Gear, Steps - 1)
}

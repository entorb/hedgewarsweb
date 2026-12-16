// Gear views of the flying weapons (RC plane, jetpack, birdy, egg), see uGearsRender.pas DrawGear.

import type { GameObjects, Scene } from "phaser"
import { i18n } from "../../data/i18n.ts"
import {
  cGearContourThreshold,
  gmLeft,
  gmRight,
  gmUp,
  gstAnimation,
  gsttmpFlag,
  JETPACK_FUEL_INFINITE,
} from "../../engine/consts.ts"
import { hwMulI, hwRound } from "../../engine/fixed.ts"
import type { TGear } from "../../engine/gears/gear.ts"
import { landState } from "../../engine/land/land.ts"
import { themeState } from "../../engine/land/theme.ts"
import { TGearType, TSprite, TWorldEdge } from "../../engine/types.ts"
import { vars } from "../../engine/variables.ts"
import { frameIndex, spriteKey } from "../assets/spriteStore.ts"

export interface FlyerShown {
  sprite: GameObjects.Sprite
  extras?: GameObjects.Sprite[]
}

export const flyerSprites: Partial<Record<TGearType, TSprite>> = {
  [TGearType.gtRCPlane]: TSprite.sprPlane,
  [TGearType.gtJetpack]: TSprite.sprJetpack,
  [TGearType.gtBirdy]: TSprite.sprBirdy,
  [TGearType.gtEgg]: TSprite.sprEgg,
  [TGearType.gtTeleport]: TSprite.sprTeleport,
}

// uGearsRender.pas:336 contour for gears hidden by opaque water; edge = water-line margin, side = sea wall margin
export const CONTOUR_DEPTH = 10 // above the water layers (backdrop NEAR_DEPTH 9..9.5)
export function needsContour(x: number, y: number, edge: number, side: number): boolean {
  const opacity = vars.SuddenDeathDmg ? themeState.SDWaterOpacity : themeState.WaterOpacity
  if (opacity <= cGearContourThreshold) return false
  const sea =
    landState.WorldEdge === TWorldEdge.weSea &&
    (x < landState.leftX + side || x > landState.rightX - side)
  return landState.cWaterLine < y + edge || sea
}

// extra overlay sprites created next to the main sprite
export function createFlyerExtras(scene: Scene, g: TGear): GameObjects.Sprite[] {
  const spr = flyerSprites[g.Kind]
  if (spr === undefined) return []
  const mk = (): GameObjects.Sprite => scene.add.sprite(0, 0, spriteKey(spr)).setDepth(5)
  if (g.Kind === TGearType.gtRCPlane || g.Kind === TGearType.gtTeleport) return [mk()]
  if (g.Kind === TGearType.gtJetpack) {
    // flames: up, left, right, then the underwater contour
    return [mk(), mk(), mk(), mk().setDepth(CONTOUR_DEPTH)]
  }
  return []
}

// uGearsHandlersMess.pas:4536 "Fuel: n" above the jetpack hog
export function createFuelText(scene: Scene): GameObjects.Text {
  return scene.add
    .text(0, 0, "", {
      fontFamily: "sans-serif",
      fontSize: "11px",
      color: "#fff",
      stroke: "#000",
      strokeThickness: 3,
    })
    .setOrigin(0.5, 0.5)
    .setDepth(7)
}

// uGearsRender.pas:1208 base sprite, thrust flames while above water, fuel text (Damage = Health / 20)
function drawJetpack(
  g: TGear,
  s: FlyerShown & { tag?: GameObjects.Text },
  x: number,
  y: number,
): void {
  const { scene } = s.sprite
  const f = (n: number): number => frameIndex(scene, TSprite.sprJetpack, n)
  const dry = landState.cWaterLine > y + g.Radius
  s.sprite.setFrame(f(0)).setDepth(5.5)
  const flames: [number, number, number][] = [
    [gmUp, 0, 4],
    [gmLeft, 4, 4],
    [gmRight, -4, 4],
  ]
  const hog = g.Hedgehog?.Gear ?? g
  const contour = needsContour(hwRound(hog.X), hwRound(hog.Y), hog.Radius - 16, 0)
  for (const [i, o] of (s.extras ?? []).entries()) {
    if (i === 3) {
      o.setFrame(f(4)).setPosition(x, y).setVisible(contour)
      continue
    }
    const [mask, dx, dy] = flames[i] ?? [0, 0, 0]
    o.setFrame(f(i + 1))
      .setDepth(5.5)
      .setPosition(x + dx, y + dy)
      .setVisible(dry && (g.MsgParam & mask) !== 0)
  }
  s.tag
    ?.setText(g.Health === JETPACK_FUEL_INFINITE ? "" : i18n("Fuel: %1", g.Damage))
    .setPosition(x, y - 40)
}

// uGearsRender.pas:1351 body tinted with the clan color + untinted overlay, heading Angle
function drawRCPlane(g: TGear, s: FlyerShown, x: number, y: number): void {
  const { scene } = s.sprite
  let angle = (g.Angle * 360) / 4096
  if (g.Tag < 0) angle = 360 - angle
  const f = (n: number): number => frameIndex(scene, TSprite.sprPlane, n)
  s.sprite
    .setFrame(f(0))
    .setTint(g.Tint >>> 8)
    .setFlipX(g.Tag < 0)
    .setAngle(angle - 90)
  for (const o of s.extras ?? []) {
    o.setFrame(f(1))
      .setPosition(x, y)
      .setFlipX(g.Tag < 0)
      .setAngle(angle - 90)
  }
}

// uGearsRender.pas:1608 birdy: flies in (ease out), hovers with flapping wings, flies off (ease in)
function birdyAnimPos(g: TGear, x: number, y: number): { x: number; y: number; scale: number } {
  const t = g.Timer
  const far = Math.max(Math.max(landState.LAND_WIDTH, 4096) + 1024, 0)
  if ((g.State & gsttmpFlag) === 0) {
    const startX = g.Tag < 0 ? Math.max(far, x + 2048) : Math.min(-far, x - 2048)
    const startY = y - 1024
    return {
      x: startX + Math.round((x - startX) * (1 - 2 ** ((-10 * t) / 2000))),
      y: startY + Math.round((y - startY) * Math.sqrt(1 - (t / 2000 - 1) ** 2)),
      scale: Math.min(t / 750, 1),
    }
  }
  const endX = g.Tag > 0 ? Math.max(far, x + 2048) : Math.min(-far, x - 2048)
  const endY = y + 1024
  return {
    x: x + Math.round((endX - x) * 2 ** (10 * (t / 2000 - 1))) + hwRound(hwMulI(g.dX, t)),
    y:
      y +
      Math.round((endY - y) * Math.cos((t / 2000) * (Math.PI / 2)) - (endY - y)) +
      hwRound(hwMulI(g.dY, t)),
    scale: Math.min((2000 - t) / 750, 1),
  }
}

function drawBirdy(g: TGear, s: FlyerShown, x: number, y: number): void {
  const { scene } = s.sprite
  const ms = scene.time.now
  const wing = g.Health < 250 ? ms / 128 : ms / 256
  const frame = ((g.Pos >> 6) | Math.trunc(wing)) % 2
  const p = (g.State & gstAnimation) === 0 ? { x, y, scale: 1 } : birdyAnimPos(g, x, y)
  s.sprite
    .setFrame(frameIndex(scene, TSprite.sprBirdy, frame))
    .setPosition(p.x, p.y)
    .setFlipX(g.Tag < 0)
    .setScale(p.scale)
    .setDepth(5.6)
}

// uGearsRender.pas:1554 old spot vanishes (frame Pos) while the hog appears at the new one (11 - Pos)
function drawTeleport(g: TGear, s: FlyerShown, x: number, y: number): void {
  const { scene } = s.sprite
  const hh = g.Hedgehog?.Gear
  const f = (n: number): number =>
    frameIndex(scene, TSprite.sprTeleport, Math.max(0, Math.min(11, n)))
  s.sprite
    .setVisible((g.State & gstAnimation) !== 0)
    .setFrame(f(g.Pos))
    .setPosition(x + 1, y - 3)
    .setFlipX(g.dX.isNegative)
    .setDepth(5)
  s.extras?.[0]
    ?.setVisible(hh != null)
    .setFrame(f(11 - g.Pos))
    .setPosition(hh ? hwRound(hh.X) + 1 : 0, hh ? hwRound(hh.Y) - 3 : 0)
    .setFlipX(hh?.dX.isNegative ?? false)
    .setDepth(5)
}

export function drawFlyer(
  g: TGear,
  s: FlyerShown & { tag?: GameObjects.Text },
  x: number,
  y: number,
): void {
  if (g.Kind === TGearType.gtRCPlane) drawRCPlane(g, s, x, y)
  else if (g.Kind === TGearType.gtJetpack) drawJetpack(g, s, x, y)
  else if (g.Kind === TGearType.gtTeleport) drawTeleport(g, s, x, y)
  else if (g.Kind === TGearType.gtBirdy) drawBirdy(g, s, x, y)
  else s.sprite.setFrame(frameIndex(s.sprite.scene, TSprite.sprEgg, 0)).setAngle(g.DirAngle) // egg
}

// Gear sprites (subset of uGearsRender.pas): hedgehogs with name/health tags, crosshair,
// mines, barrels, graves, flames. Reads engine state each frame, never writes it.
import type { GameObjects, Scene } from "phaser"
import { GetCurAmmoEntry } from "../engine/ammos.ts"
import {
  cMaxAngle,
  cPowerDivisor,
  gstAnimation,
  gstAttacking,
  gstChooseTarget,
  gstDrowning,
  gstFrozen,
  gstHHDriven,
  gstMoving,
  gsttmpFlag,
  posCaseAmmo,
  posCaseHealth,
  posCaseUtility,
} from "../engine/consts.ts"
import { visualRandom } from "../engine/events.ts"
import { hwFloat2Float, hwRound, isZero } from "../engine/fixed.ts"
import type { TGear } from "../engine/gears/gear.ts"
import { RopePoints } from "../engine/gears/handlers/rope.ts"
import { landState } from "../engine/land/land.ts"
import { TAmmoType, TGearType, TSprite, TVisualGearType, TWorldEdge } from "../engine/types.ts"
import { vars } from "../engine/variables.ts"
import { AddVisualGear } from "../engine/visual/visualGears.ts"
import { createHogLayers, drawHogLayers, type HogLayers, preloadHogSprites } from "./hogView.ts"
import { RopeNodes } from "./ropeNodes.ts"
import { frameIndex, queueSprite, spriteKey } from "./spriteStore.ts"
import { SpritesData } from "./sprites.ts"

const G = "data/Graphics"

// key, file, frame size (uVariables.pas SpritesData)
const sheets: [string, string, number][] = [
  ["hhwalk", `${G}/Hedgehog.png`, 32],
  ["hhidle", `${G}/Hedgehog/Idle.png`, 32],
  ["barrel", `${G}/Explosives.png`, 48],
  ["grave", `${G}/Graves/Statue.png`, 32],
  ["crosshair", `${G}/Crosshair.png`, 32],
]

// gear kinds drawn rotated along their flight path from the generated sprite table
// (uGearsRender.pas DrawGear: DrawSpriteRotated(spr, x, y, 0, DxDy2Angle(dY, dX)))
const flightSprites: Partial<Record<TGearType, TSprite>> = {
  [TGearType.gtShell]: TSprite.sprBazookaShell,
  [TGearType.gtMortar]: TSprite.sprMortar,
  [TGearType.gtAirBomb]: TSprite.sprAirBomb,
}

// turn with DirAngle (CalcRotationDirAngle); cluster fragments keep 0
const spinSprites: Partial<Record<TGearType, TSprite>> = {
  [TGearType.gtGrenade]: TSprite.sprBomb,
  [TGearType.gtClusterBomb]: TSprite.sprClusterBomb,
  [TGearType.gtCluster]: TSprite.sprClusterParticle,
  [TGearType.gtMine]: TSprite.sprMineOff,
}

// uGearsRender.pas:1453 crate sprite per content flag, idle frame from t = RealTicks shr 6
const caseSprites: [pos: number, spr: TSprite, frame: (t: number) => number][] = [
  [posCaseAmmo, TSprite.sprCase, (t) => (t % 64 > 18 ? 0 : t % 64)],
  [posCaseHealth, TSprite.sprFAid, (t) => ((t + 38) % 64 > 13 ? 0 : (t + 38) % 64)],
  [posCaseUtility, TSprite.sprUtility, (t) => (t % 70 > 23 ? 0 : t % 70) % 12],
]

export function preloadGearSprites(scene: Scene, theme: string): void {
  for (const [key, url, size] of sheets)
    scene.load.spritesheet(key, url, { frameWidth: size, frameHeight: size })
  const extra = [
    TSprite.sprPower,
    TSprite.sprFlame,
    TSprite.sprExplosivesRoll,
    TSprite.sprDynamite,
    TSprite.sprParachute,
    TSprite.sprRopeHook,
    TSprite.sprMineOn,
    TSprite.sprMineDead,
    TSprite.sprAirplane,
    ...caseSprites.map(([, spr]) => spr),
  ]
  for (const spr of [...Object.values(flightSprites), ...Object.values(spinSprites), ...extra])
    queueSprite(scene, spr, "")
  for (const spr of [TSprite.sprAmGirder, TSprite.sprAmRubber, TSprite.sprRopeNode])
    queueSprite(scene, spr, theme)
  preloadHogSprites(scene)
}

// uUtils.pas DxDy2Angle (degrees)
const dxDy2Angle = (g: TGear): number =>
  (Math.atan2(hwFloat2Float(g.dY), hwFloat2Float(g.dX)) * 180) / Math.PI

// DrawTextureRotated stretches the whole texture over 2·Width × 2·Height
function addFlightSprite(scene: Scene, spr: TSprite): GameObjects.Sprite {
  const d = SpritesData[spr] as (typeof SpritesData)[number]
  return scene.add
    .sprite(0, 0, spriteKey(spr), "__BASE")
    .setDisplaySize(d.w * 2, d.h * 2)
    .setDepth(5)
}

const POWER_SEGMENTS = 25 // (cMaxPower * 24) div cPowerDivisor + 1

const caseSprite = (g: TGear) =>
  caseSprites.find(([pos]) => (g.Pos & pos) !== 0) ?? (caseSprites[0] as (typeof caseSprites)[0])

// Pascal sprite frames run down the first column, Phaser numbers row-major
const colMajor = (frame: number, rows: number, cols: number): number =>
  (frame % rows) * cols + Math.trunc(frame / rows)

interface Shown {
  sprite: GameObjects.Sprite
  tag?: GameObjects.Text
  layers?: HogLayers
  extras?: GameObjects.Sprite[] // overlay sprites (airplane frames)
}

const css = (rgb: number): string => `#${(rgb & 0xff_ff_ff).toString(16).padStart(6, "0")}`

export class GearView {
  private readonly shown = new Map<TGear, Shown>()
  private readonly crosshair: GameObjects.Sprite
  private readonly placing: GameObjects.Sprite
  private readonly power: GameObjects.Sprite[]
  private readonly rope: GameObjects.Graphics
  private readonly hook: GameObjects.Sprite
  private readonly nodes: RopeNodes

  constructor(private readonly scene: Scene) {
    this.crosshair = scene.add.sprite(0, 0, "crosshair").setDepth(6).setVisible(false)
    this.placing = scene.add.sprite(0, 0, spriteKey(TSprite.sprAmGirder)).setDepth(6).setAlpha(0.6)
    this.placing.setVisible(false)
    this.rope = scene.add.graphics().setDepth(4)
    this.nodes = new RopeNodes(scene)
    this.hook = addFlightSprite(scene, TSprite.sprRopeHook).setVisible(false)
    this.power = Array.from({ length: POWER_SEGMENTS }, () =>
      scene.add.sprite(0, 0, spriteKey(TSprite.sprPower)).setDepth(6).setVisible(false),
    )
  }

  private create(g: TGear): Shown | null {
    const spr = flightSprites[g.Kind] ?? spinSprites[g.Kind]
    if (spr !== undefined) {
      const s: Shown = { sprite: addFlightSprite(this.scene, spr) }
      this.shown.set(g, s)
      return s
    }
    if (g.Kind === TGearType.gtAirAttack) {
      const s = this.createPlane()
      this.shown.set(g, s)
      return s
    }
    const key = {
      [TGearType.gtHedgehog]: "hhidle",
      [TGearType.gtExplosives]: "barrel",
      [TGearType.gtGrave]: "grave",
      [TGearType.gtFlame]: spriteKey(TSprite.sprFlame),
      [TGearType.gtDynamite]: spriteKey(TSprite.sprDynamite),
      [TGearType.gtParachute]: spriteKey(TSprite.sprParachute),
      [TGearType.gtCase]: spriteKey(caseSprite(g)[1]),
    }[g.Kind as number]
    if (!key) return null
    const sprite = this.scene.add.sprite(0, 0, key).setDepth(5)
    const s: Shown = { sprite }
    const hh = g.Hedgehog
    if (g.Kind === TGearType.gtHedgehog && hh) {
      const color = css(hh.Team.Clan?.Color ?? 0xff_ff_ff)
      s.tag = this.scene.add.text(0, 0, "", {
        fontFamily: "sans-serif",
        fontSize: "11px",
        color,
        stroke: "#000",
        strokeThickness: 3,
        align: "center",
      })
      s.tag.setOrigin(0.5, 1).setDepth(7)
      s.layers = createHogLayers(this.scene)
    }
    this.shown.set(g, s)
    return s
  }

  // uGearsRender.pas:1542 plane = body (clan tint) + detail + propeller (sea edge: frame 3) overlays
  private createPlane(): Shown {
    const mk = (): GameObjects.Sprite =>
      this.scene.add.sprite(0, 0, spriteKey(TSprite.sprAirplane)).setDepth(5)
    const sprite = mk() // body first: same depth, so the overlays draw above it
    return { sprite, extras: [mk(), mk()] }
  }

  private drawPlane(g: TGear, s: Shown, x: number, y: number): void {
    const spr = TSprite.sprAirplane
    const frames = [0, 1, landState.WorldEdge === TWorldEdge.weSea ? 3 : 2]
    for (const [i, o] of [s.sprite, ...(s.extras ?? [])].entries()) {
      o.setFrame(frameIndex(this.scene, spr, frames[i] ?? 0))
        .setPosition(x, y)
        .setFlipX(g.Tag < 0)
    }
    s.sprite.setTint(g.Tint >>> 8)
  }

  // uGearsRender.pas:1409 mine sprite by state
  private drawMine(g: TGear, s: Shown): void {
    const armed = (g.State & gstAttacking) !== 0 && (g.Timer & 0x3_ff) >= 420
    const spr =
      g.Health === 0 ? TSprite.sprMineDead : armed ? TSprite.sprMineOn : TSprite.sprMineOff
    s.sprite.setTexture(spriteKey(spr), "__BASE").setAngle(g.DirAngle)
  }

  // uGearsRender.pas:1514 fuse sparks, spawned by the view as unsynced visual gears
  private dynamiteSparks(g: TGear): void {
    if (visualRandom(3) !== 0 || (g.State & gstDrowning) !== 0) return
    AddVisualGear(
      hwRound(g.X) + 12 - (g.Tag >> 1),
      hwRound(g.Y) - 16,
      TVisualGearType.vgtStraightShot,
      TSprite.sprStar,
    )
  }

  private drawHog(g: TGear, s: Shown, x: number, y: number): void {
    const hh = g.Hedgehog
    if (s.layers) drawHogLayers(this.scene, g, s.sprite, s.layers)
    s.tag?.setText(`${hh?.Name ?? ""}\n${g.Health}`).setPosition(x, y - 14)
  }

  // uGearsRender.pas:1497 rolling barrels turn along DirAngle, resting ones show health
  private drawBarrel(g: TGear, s: Shown, x: number, y: number): void {
    if ((g.State & gstAnimation) === 0) {
      s.sprite.setTexture(
        "barrel",
        colMajor(Math.min(19, Math.trunc((60 - Math.max(g.Health, 0)) / 3)), 10, 2),
      )
      s.sprite.setAngle(0)
      return
    }
    const frame = (g.State & gsttmpFlag) === 0 ? 0 : 1
    const spr = TSprite.sprExplosivesRoll
    s.sprite.setTexture(spriteKey(spr), frameIndex(this.scene, spr, frame))
    s.sprite.setPosition(x, y + 4).setAngle(g.DirAngle)
  }

  // uGearsRender.pas:1537 DrawTextureF(sprFlame, 2 / (Tag mod 3 + 2), (RealTicks shr 7 + Tag) mod 8)
  private drawFlame(g: TGear, s: Shown): void {
    const frame = (Math.trunc(this.scene.time.now / 128) + g.Tag) % 8
    s.sprite
      .setFrame(frameIndex(this.scene, TSprite.sprFlame, frame))
      .setScale(2 / ((g.Tag % 3) + 2))
      .setFlipX((g.Tag & 1) !== 0)
  }

  // uGearsRender.pas:1453 DrawSprite(spr, x - 24, y - 24, i), frozen crates show frame 0
  // shortcut: the spawn drop-in animation (Timer <= 1000, sprites scaled in) is not drawn
  private drawCase(g: TGear, s: Shown): void {
    const [, spr, frame] = caseSprite(g)
    const i = (g.State & gstFrozen) === 0 ? frame(Math.trunc(this.scene.time.now / 64)) : 0
    s.sprite.setVisible(g.Timer > 1000).setFrame(frameIndex(this.scene, spr, i))
  }

  // per-kind drawing after the sprite got its position; flight/spin sprites only turn
  private readonly drawers: Partial<
    Record<TGearType, (g: TGear, s: Shown, x: number, y: number) => void>
  > = {
    [TGearType.gtHedgehog]: (g, s, x, y) => this.drawHog(g, s, x, y),
    [TGearType.gtMine]: (g, s) => this.drawMine(g, s),
    [TGearType.gtExplosives]: (g, s, x, y) => this.drawBarrel(g, s, x, y),
    [TGearType.gtFlame]: (g, s) => this.drawFlame(g, s),
    [TGearType.gtCase]: (g, s) => this.drawCase(g, s),
    // uGearsRender.pas:1512 sprDynamite frame (Tag and 1, Tag shr 1) = raw index Tag in the 2-column sheet
    [TGearType.gtDynamite]: (g, s) => {
      s.sprite.setFrame(Math.min(g.Tag, 31))
      this.dynamiteSparks(g)
    },
    [TGearType.gtAirAttack]: (g, s, x, y) => this.drawPlane(g, s, x, y),
    // uGearsRender.pas:1540 DrawSprite(sprParachute, x - 24, y - 48): canopy sits above the hog
    [TGearType.gtParachute]: (_g, s, _x, y) => s.sprite.setY(y - 24),
    [TGearType.gtGrave]: (g, s) =>
      s.sprite.setFrame(Math.trunc(this.scene.time.now / 128 + g.uid) & 15),
  }

  private drawKind(g: TGear, s: Shown, x: number, y: number): void {
    const draw = this.drawers[g.Kind]
    if (draw) draw(g, s, x, y)
    else if (flightSprites[g.Kind] !== undefined) s.sprite.setAngle(dxDy2Angle(g))
    else if (spinSprites[g.Kind] !== undefined) s.sprite.setAngle(g.DirAngle)
  }

  private drawCrosshair(): void {
    const g = vars.CurrentHedgehog?.Gear
    const show =
      g != null &&
      (g.State & gstHHDriven) !== 0 &&
      vars.CurAmmoGear === null &&
      (g.State & gstMoving) === 0
    this.crosshair.setVisible(show)
    if (!(show && g)) return
    // uWorld.pas DrawCrosshair: 32 px from the hog along the aim angle
    const a = (g.Angle * Math.PI) / cMaxAngle
    const dir = g.dX.isNegative ? -1 : 1
    this.crosshair.setPosition(
      hwRound(g.X) + dir * Math.sin(a) * 32,
      hwRound(g.Y) - Math.cos(a) * 32,
    )
  }

  // uWorld.pas:1844 target cursor: girder/rubber preview, else the crosshair, at the mouse position
  private drawTargetCursor(): void {
    const hh = vars.CurrentHedgehog
    const g = hh?.Gear
    const choosing = hh && g && (g.State & gstChooseTarget) !== 0 && vars.isCursorVisible
    const ammo = hh?.CurAmmoType
    const girder = ammo === TAmmoType.amGirder || ammo === TAmmoType.amRubber
    const p = this.scene.input.activePointer
    this.placing.setVisible(Boolean(choosing && girder))
    if (!choosing) return
    if (girder && hh) {
      const spr = ammo === TAmmoType.amGirder ? TSprite.sprAmGirder : TSprite.sprAmRubber
      this.placing
        .setTexture(spriteKey(spr), frameIndex(this.scene, spr, GetCurAmmoEntry(hh).Pos))
        .setPosition(p.worldX, p.worldY)
    } else {
      this.crosshair.setVisible(true).setPosition(p.worldX, p.worldY)
    }
  }

  // uWorld.pas RenderAttackBar (AttackBar = 2): segments along the aim while charging
  private drawPowerBar(): void {
    const g = vars.CurrentHedgehog?.Gear
    const n = g && vars.AttackBar === 2 ? Math.trunc((g.Power * 24) / cPowerDivisor) : -1
    for (const [i, seg] of this.power.entries()) seg.setVisible(i <= n)
    if (!g || n < 0) return
    const a = (g.Angle * Math.PI) / cMaxAngle
    const tdx = (g.dX.isNegative ? -1 : 1) * Math.sin(a)
    const tdy = -Math.cos(a)
    for (let i = 0; i <= n; i++)
      (this.power[i] as GameObjects.Sprite)
        .setPosition(
          hwRound(g.X) + Math.round(tdx * (24 + i * 2)),
          hwRound(g.Y) + Math.round(tdy * (24 + i * 2)),
        )
        .setFrame(frameIndex(this.scene, TSprite.sprPower, i))
  }

  // uGearsRender.pas:60 DrawRopeLinesRQ + hook sprite (DrawRope)
  // plain two-pass lines only while the RopeNode texture is missing
  private drawRope(): void {
    const g = vars.CurAmmoGear
    const hog = g?.Hedgehog?.Gear
    const show = g?.Kind === TGearType.gtRope && hog != null
    const visible = show && (RopePoints.Count > 0 || !isZero(g.Elasticity))
    this.rope.clear()
    this.hook.setVisible(visible)
    if (!(visible && hog)) {
      this.nodes.hide()
      return
    }
    const pts = RopePoints.ar
      .slice(0, RopePoints.Count)
      .map((p) => ({ x: hwRound(p.X), y: hwRound(p.Y) }))
    pts.push({ x: hwRound(g.X), y: hwRound(g.Y) }, { x: hwRound(hog.X), y: hwRound(hog.Y) })
    if (this.nodes.available) this.nodes.draw(pts)
    else this.drawRopeLines(pts, g.Tint >>> 8)
    const first = pts[0] as { x: number; y: number }
    const angle = RopePoints.Count > 0 ? RopePoints.HookAngle : dxDy2Angle(g)
    this.hook.setPosition(first.x, first.y).setAngle(angle)
  }

  private drawRopeLines(pts: readonly { x: number; y: number }[], tint: number): void {
    const dark =
      (Math.trunc((tint >>> 16) / 3) << 16) |
      (Math.trunc(((tint >> 8) & 0xff) / 3) << 8) |
      Math.trunc((tint & 0xff) / 3)
    for (const [width, color] of [
      [3, dark],
      [2, tint],
    ] as const) {
      this.rope.lineStyle(width, color).beginPath()
      for (const p of pts) this.rope.lineTo(p.x, p.y)
      this.rope.strokePath()
    }
  }

  // sync sprites with the engine gear list
  update(): void {
    const seen = new Set<TGear>()
    for (let g = vars.GearsList; g !== null; g = g.NextGear) {
      const s = this.shown.get(g) ?? this.create(g)
      if (!s) continue
      seen.add(g)
      const x = hwRound(g.X)
      const y = hwRound(g.Y)
      s.sprite.setPosition(x, y)
      this.drawKind(g, s, x, y)
    }
    for (const [g, s] of this.shown) {
      if (seen.has(g)) continue
      s.sprite.destroy()
      s.tag?.destroy()
      for (const o of [...Object.values(s.layers ?? {}), ...(s.extras ?? [])]) o.destroy()
      this.shown.delete(g)
    }
    this.drawCrosshair()
    this.drawTargetCursor()
    this.drawPowerBar()
    this.drawRope()
  }
}

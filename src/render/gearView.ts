// Gear sprites (subset of uGearsRender.pas): hedgehogs with name/health tags, crosshair,
// mines, barrels, graves, flames. Reads engine state each frame, never writes it.
import type { GameObjects, Scene } from "phaser"
import {
  cMaxAngle,
  cPowerDivisor,
  gstAnimation,
  gstHHDriven,
  gstMoving,
  gsttmpFlag,
} from "../engine/consts.ts"
import { hwFloat2Float, hwRound } from "../engine/fixed.ts"
import type { TGear } from "../engine/gears/gear.ts"
import { TGearType, TSprite } from "../engine/types.ts"
import { vars } from "../engine/variables.ts"
import { frameIndex, queueSprite, spriteKey } from "./spriteStore.ts"
import { SpritesData } from "./sprites.ts"

const G = "data/Graphics"

// key, file, frame size (uVariables.pas SpritesData)
const sheets: [string, string, number][] = [
  ["hhwalk", `${G}/Hedgehog.png`, 32],
  ["hhidle", `${G}/Hedgehog/Idle.png`, 32],
  ["mine", `${G}/MineOff.png`, 8],
  ["barrel", `${G}/Explosives.png`, 48],
  ["grave", `${G}/Graves/Statue.png`, 32],
  ["crosshair", `${G}/Crosshair.png`, 32],
]

// gear kinds drawn rotated along their flight path from the generated sprite table
// (uGearsRender.pas DrawGear: DrawSpriteRotated(spr, x, y, 0, DxDy2Angle(dY, dX)))
const flightSprites: Partial<Record<TGearType, TSprite>> = {
  [TGearType.gtShell]: TSprite.sprBazookaShell,
  [TGearType.gtMortar]: TSprite.sprMortar,
}

// turn with DirAngle (CalcRotationDirAngle); cluster fragments keep 0
const spinSprites: Partial<Record<TGearType, TSprite>> = {
  [TGearType.gtGrenade]: TSprite.sprBomb,
  [TGearType.gtClusterBomb]: TSprite.sprClusterBomb,
  [TGearType.gtCluster]: TSprite.sprClusterParticle,
}

export function preloadGearSprites(scene: Scene): void {
  for (const [key, url, size] of sheets)
    scene.load.spritesheet(key, url, { frameWidth: size, frameHeight: size })
  const extra = [TSprite.sprPower, TSprite.sprFlame, TSprite.sprExplosivesRoll]
  for (const spr of [...Object.values(flightSprites), ...Object.values(spinSprites), ...extra])
    queueSprite(scene, spr, "")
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

// Pascal sprite frames run down the first column, Phaser numbers row-major
const colMajor = (frame: number, rows: number, cols: number): number =>
  (frame % rows) * cols + Math.trunc(frame / rows)

interface Shown {
  sprite: GameObjects.Sprite
  tag?: GameObjects.Text
  lastX: number
}

const css = (rgb: number): string => `#${(rgb & 0xff_ff_ff).toString(16).padStart(6, "0")}`

export class GearView {
  private readonly shown = new Map<TGear, Shown>()
  private readonly crosshair: GameObjects.Sprite
  private readonly power: GameObjects.Sprite[]

  constructor(private readonly scene: Scene) {
    this.crosshair = scene.add.sprite(0, 0, "crosshair").setDepth(6).setVisible(false)
    this.power = Array.from({ length: POWER_SEGMENTS }, () =>
      scene.add.sprite(0, 0, spriteKey(TSprite.sprPower)).setDepth(6).setVisible(false),
    )
  }

  private create(g: TGear): Shown | null {
    const spr = flightSprites[g.Kind] ?? spinSprites[g.Kind]
    if (spr !== undefined) {
      const s: Shown = { sprite: addFlightSprite(this.scene, spr), lastX: hwRound(g.X) }
      this.shown.set(g, s)
      return s
    }
    const key = {
      [TGearType.gtHedgehog]: "hhidle",
      [TGearType.gtMine]: "mine",
      [TGearType.gtExplosives]: "barrel",
      [TGearType.gtGrave]: "grave",
      [TGearType.gtFlame]: spriteKey(TSprite.sprFlame),
    }[g.Kind as number]
    if (!key) return null
    const sprite = this.scene.add.sprite(0, 0, key).setDepth(5)
    const s: Shown = { sprite, lastX: hwRound(g.X) }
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
    }
    this.shown.set(g, s)
    return s
  }

  private drawHog(g: TGear, s: Shown, x: number, y: number): void {
    const hh = g.Hedgehog
    const walking = x !== s.lastX || (g.State & gstMoving) !== 0
    // uGearsRender.pas: walking uses HHTexture row 0, step visStepPos div 2; idle is sprHHIdle (19 frames)
    if (walking) s.sprite.setTexture("hhwalk", (hh?.visStepPos ?? 0) >> 1)
    else
      s.sprite.setTexture(
        "hhidle",
        colMajor((Math.trunc(this.scene.time.now / 128) + g.Pos) % 19, 16, 2),
      )
    s.sprite.setFlipX(g.dX.isNegative)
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

  private drawKind(g: TGear, s: Shown, x: number, y: number): void {
    const k = g.Kind
    if (k === TGearType.gtHedgehog) this.drawHog(g, s, x, y)
    else if (flightSprites[k] !== undefined) s.sprite.setAngle(dxDy2Angle(g))
    else if (spinSprites[k] !== undefined) s.sprite.setAngle(g.DirAngle)
    else if (k === TGearType.gtExplosives) this.drawBarrel(g, s, x, y)
    else if (k === TGearType.gtFlame) this.drawFlame(g, s)
    else if (k === TGearType.gtGrave)
      s.sprite.setFrame(Math.trunc(this.scene.time.now / 128 + g.uid) & 15)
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
      s.lastX = x
    }
    for (const [g, s] of this.shown) {
      if (seen.has(g)) continue
      s.sprite.destroy()
      s.tag?.destroy()
      this.shown.delete(g)
    }
    this.drawCrosshair()
    this.drawPowerBar()
  }
}

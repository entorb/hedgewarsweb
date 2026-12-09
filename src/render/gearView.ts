// Gear sprites (subset of uGearsRender.pas): hedgehogs with name/health tags, crosshair,
// mines, barrels, graves. Reads engine state each frame, never writes it.
import type { GameObjects, Scene } from "phaser"
import { cMaxAngle, gstHHDriven, gstMoving } from "../engine/consts.ts"
import { hwRound } from "../engine/fixed.ts"
import type { TGear } from "../engine/gears/gear.ts"
import { TGearType } from "../engine/types.ts"
import { vars } from "../engine/variables.ts"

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

export function preloadGearSprites(scene: Scene): void {
  for (const [key, url, size] of sheets)
    scene.load.spritesheet(key, url, { frameWidth: size, frameHeight: size })
}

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

  constructor(private readonly scene: Scene) {
    this.crosshair = scene.add.sprite(0, 0, "crosshair").setDepth(6).setVisible(false)
  }

  private create(g: TGear): Shown | null {
    const key = {
      [TGearType.gtHedgehog]: "hhidle",
      [TGearType.gtMine]: "mine",
      [TGearType.gtExplosives]: "barrel",
      [TGearType.gtGrave]: "grave",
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
      if (g.Kind === TGearType.gtHedgehog) this.drawHog(g, s, x, y)
      else if (g.Kind === TGearType.gtExplosives)
        s.sprite.setFrame(
          colMajor(Math.min(19, Math.trunc((60 - Math.max(g.Health, 0)) / 3)), 10, 2),
        )
      else if (g.Kind === TGearType.gtGrave)
        s.sprite.setFrame(Math.trunc(this.scene.time.now / 128 + g.uid) & 15)
      s.lastX = x
    }
    for (const [g, s] of this.shown) {
      if (seen.has(g)) continue
      s.sprite.destroy()
      s.tag?.destroy()
      this.shown.delete(g)
    }
    this.drawCrosshair()
  }
}

// Draws engine visual gears (render-only): explosion sprite, smoke, smoke trace, health tags.
import type { GameObjects, Scene } from "phaser"
import { TSprite, TVisualGearType } from "../engine/types.ts"
import { type TVisualGear, VisualGears } from "../engine/visual/visualGears.ts"
import { frameIndex, queueSprite, spriteKey } from "./spriteStore.ts"

const css = (rgb: number): string => `#${(rgb & 0xff_ff_ff).toString(16).padStart(6, "0")}`

export const preloadVisualSprites = (scene: Scene, theme: string): void => {
  for (const s of [TSprite.sprExplosion50, TSprite.sprSmoke, TSprite.sprSmokeTrace])
    queueSprite(scene, s, theme)
}

export class VisualView {
  private readonly shown = new Map<TVisualGear, GameObjects.Sprite | GameObjects.Text>()
  private readonly lines: GameObjects.Graphics

  constructor(private readonly scene: Scene) {
    this.lines = scene.add.graphics().setDepth(9)
  }

  // uVisualGears.pas:210 vgtLineTrail: fading yellow-white line from (X,Y) to (dX,dY)
  private drawLines(): void {
    const gfx = this.lines.clear()
    for (const g of VisualGears) {
      if (g.Kind !== TVisualGearType.vgtLineTrail) continue
      const a = Math.min(g.Timer, g.Tint & 0xff) / 255
      const color = (0xff << 16) | (Math.min(g.Timer, 0xc0) << 8) | Math.min(g.Timer, 0x80)
      gfx.lineStyle(1, color, a).lineBetween(g.X, g.Y, g.dX, g.dY)
    }
  }

  private create(g: TVisualGear): GameObjects.Sprite | GameObjects.Text | null {
    const add = this.scene.add
    switch (g.Kind) {
      case TVisualGearType.vgtExplosion:
        return add.sprite(0, 0, spriteKey(TSprite.sprExplosion50)).setDepth(10)
      case TVisualGearType.vgtSmoke:
        return add.sprite(0, 0, spriteKey(TSprite.sprSmoke)).setDepth(4)
      case TVisualGearType.vgtSmokeTrace:
        return add.sprite(0, 0, spriteKey(TSprite.sprSmokeTrace)).setOrigin(0).setDepth(4)
      case TVisualGearType.vgtHealthTag: {
        const color = g.Hedgehog?.Team.Clan?.Color ?? 0xff_ff_ff
        return add
          .text(0, 0, String(g.State), {
            fontFamily: "sans-serif",
            fontSize: "14px",
            color: css(color),
            stroke: "#000",
            strokeThickness: 3,
          })
          .setOrigin(0.5, 1)
          .setDepth(11)
      }
      default:
        return null
    }
  }

  update(): void {
    this.drawLines()
    for (const g of VisualGears) {
      let o = this.shown.get(g)
      if (!o) {
        const made = this.create(g)
        if (!made) continue
        o = made
        this.shown.set(g, o)
      }
      o.setPosition(Math.round(g.X), Math.round(g.Y))
      if (g.Kind === TVisualGearType.vgtExplosion)
        (o as GameObjects.Sprite).setFrame(frameIndex(this.scene, TSprite.sprExplosion50, g.State))
      else if (g.Kind === TVisualGearType.vgtSmoke)
        (o as GameObjects.Sprite).setFrame(frameIndex(this.scene, TSprite.sprSmoke, 7 - g.Frame))
      else if (g.Kind === TVisualGearType.vgtSmokeTrace)
        // uVisualGears.pas: drawn top-left (X/Y already shifted by -16) while State < 8
        (o as GameObjects.Sprite)
          .setVisible(g.State < 8)
          .setFrame(frameIndex(this.scene, TSprite.sprSmokeTrace, Math.min(g.State, 7)))
    }
    for (const [g, o] of this.shown)
      if (!VisualGears.includes(g)) {
        o.destroy()
        this.shown.delete(g)
      }
  }
}

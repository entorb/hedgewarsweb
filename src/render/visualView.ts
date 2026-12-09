// Draws engine visual gears (render-only): explosion sprite, smoke, smoke trace, health tags.
import type { GameObjects, Scene } from "phaser"
import { gsttmpFlag } from "../engine/consts.ts"
import { TSprite, TVisualGearType } from "../engine/types.ts"
import { type TVisualGear, VisualGears } from "../engine/visual/visualGears.ts"
import { frameIndex, queueSprite, spriteKey } from "./spriteStore.ts"

const css = (rgb: number): string => `#${(rgb & 0xff_ff_ff).toString(16).padStart(6, "0")}`

export const preloadVisualSprites = (scene: Scene, theme: string): void => {
  for (const s of [
    TSprite.sprExplosion50,
    TSprite.sprSmoke,
    TSprite.sprSmokeTrace,
    TSprite.sprSmokeWhite,
    TSprite.sprBubbles,
    TSprite.sprDust,
    TSprite.sprSnowDust,
    TSprite.sprFlame,
    TSprite.sprFlake,
    TSprite.sprCloud,
    TSprite.sprStar,
  ])
    queueSprite(scene, s, theme)
}

// layer (uVisualGearsList.pas) -> Phaser depth: 0/4/5 behind the land (depth 0), 2/6 in front of it
const LAYER_DEPTH = [-5, 4, 12, 11, -3, -1, 12]

// particle kinds drawn as one centered sprite: sheet + frame (+ extra state) per gear
interface Particle {
  spr: (g: TVisualGear) => TSprite
  frame: (g: TVisualGear, t: number) => number
  // optional: place/scale/flip after setFrame
  style?: (o: GameObjects.Sprite, g: TVisualGear, t: number) => void
}
const flip7 = (g: TVisualGear): number => 7 - g.Frame
const particles: Partial<Record<TVisualGearType, Particle>> = {
  [TVisualGearType.vgtSmokeWhite]: { spr: () => TSprite.sprSmokeWhite, frame: flip7 },
  [TVisualGearType.vgtSteam]: { spr: () => TSprite.sprSmokeWhite, frame: flip7 },
  [TVisualGearType.vgtBubble]: { spr: () => TSprite.sprBubbles, frame: (g) => g.Frame },
  [TVisualGearType.vgtDust]: {
    spr: (g) => (g.State === 1 ? TSprite.sprSnowDust : TSprite.sprDust),
    frame: flip7,
    style: (o, g) => o.setFlipX(g.Tag < 0).setAngle(g.Angle),
  },
  // uVisualGears.pas:220 plain fire keeps drawing at X-8,Y; the tmp-flag ember shrinks with FrameTicks
  [TVisualGearType.vgtFire]: {
    spr: () => TSprite.sprFlame,
    frame: (g, t) => ((t >> (g.State & gsttmpFlag ? 7 : 6)) + g.Frame) % 8,
    style: (o, g) => o.setScale((g.State & gsttmpFlag) === 0 ? 1 : g.FrameTicks / 900),
  },
  [TVisualGearType.vgtStraightShot]: {
    spr: () => TSprite.sprStar,
    frame: () => 0,
    style: (o, g) =>
      o
        .setAngle(g.Angle)
        .setScale(g.Scale)
        .setFlipX(g.dX < 0)
        .setTint((g.Tint >>> 8) & 0xff_ff_ff)
        .setAlpha((g.Tint & 0xff) / 255),
  },
  [TVisualGearType.vgtFlake]: {
    spr: () => TSprite.sprFlake,
    frame: (g) => g.Frame,
    style: (o, g) => o.setAngle(g.Angle).setScale(g.Scale),
  },
  [TVisualGearType.vgtCloud]: {
    spr: () => TSprite.sprCloud,
    frame: (g) => g.Frame,
    style: (o, g) => o.setScale(g.Scale),
  },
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
      if (g.Kind === TVisualGearType.vgtNoPlaceWarn) {
        // shortcut: Pascal draws the collision texture of the blocked sprite; a red disc marks the spot
        gfx.fillStyle(g.Tint >>> 8, (g.Tint & 0xff) / 255).fillCircle(g.X, g.Y, 14)
        continue
      }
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
        return this.createParticle(g)
    }
  }

  private createParticle(g: TVisualGear): GameObjects.Sprite | null {
    const p = particles[g.Kind]
    if (!p) return null
    const sprite = this.scene.add
      .sprite(0, 0, spriteKey(p.spr(g)))
      .setDepth(LAYER_DEPTH[g.Layer] ?? 4)
    return g.Kind === TVisualGearType.vgtFire && (g.State & gsttmpFlag) === 0
      ? sprite.setOrigin(0.5, 0)
      : sprite
  }

  private updateParticle(g: TVisualGear, o: GameObjects.Sprite): void {
    const p = particles[g.Kind]
    if (!p) return
    const spr = p.spr(g)
    const t = Math.trunc(this.scene.time.now)
    o.setTexture(spriteKey(spr), frameIndex(this.scene, spr, p.frame(g, t)))
    p.style?.(o, g, t)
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
      this.updateParticle(g, o as GameObjects.Sprite)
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

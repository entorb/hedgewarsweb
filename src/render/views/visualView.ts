// Draws engine visual gears (render-only): explosion sprite, smoke, smoke trace, health tags.
import type { GameObjects, Scene } from "phaser"
import { settings } from "../../data/settings.ts"
import { teamColor } from "../../data/teamColor.ts"
import { gsttmpFlag } from "../../engine/consts.ts"
import { TSprite, TVisualGearType } from "../../engine/types.ts"
import { vars } from "../../engine/variables.ts"
import { type TVisualGear, VisualGears } from "../../engine/visual/visualGears.ts"
import { frameIndex, queueSprite, spriteKey } from "../assets/spriteStore.ts"
import { skyOffsetOf } from "./backdrop.ts"
import { renderSpeechBubbleTex, speechBubbleSprites } from "./speechBubble.ts"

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
    TSprite.sprSDFlake,
    TSprite.sprSDCloud,
    TSprite.sprSDSplash,
    TSprite.sprSDDroplet,
    TSprite.sprCloud,
    TSprite.sprStar,
    TSprite.sprSeduction,
    TSprite.sprFeather,
    TSprite.sprEgg,
    TSprite.sprNote,
    TSprite.sprExplPart,
    TSprite.sprExplPart2,
    TSprite.sprSplash,
    TSprite.sprDroplet,
    TSprite.sprBigExplosion,
    TSprite.sprSmokeRing,
    TSprite.sprShell,
    TSprite.sprBulletHit,
    TSprite.sprBeeTrace,
    TSprite.sprChunk,
    TSprite.sprAMAmmos,
    TSprite.sprCloudL,
    TSprite.sprFlakeL,
    TSprite.sprSDFlakeL,
    TSprite.sprSDCloudL,
    ...speechBubbleSprites,
  ])
    queueSprite(scene, s, theme)
}

// uVisualGears.pas GetSprite
const sdOr = (normal: TSprite, sd: TSprite): TSprite => (vars.SuddenDeathDmg ? sd : normal)

// uVisualGears.pas:128 GetSpriteByWind: mirrored variant while the wind blows left (if the theme has one)
const view: { scene: Scene | null } = { scene: null }
const flakeL = (): TSprite => sdOr(TSprite.sprFlakeL, TSprite.sprSDFlakeL)
const cloudL = (): TSprite => sdOr(TSprite.sprCloudL, TSprite.sprSDCloudL)
const windSprite = (normal: TSprite, left: () => TSprite): TSprite =>
  vars.cWindSpeedf < 0 && view.scene?.textures.exists(spriteKey(left())) ? left() : normal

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
    // State = sprite (seduction hearts), 0 = dynamite spark
    spr: (g) => (g.State === 0 ? TSprite.sprStar : (g.State as TSprite)),
    frame: () => 0,
    style: (o, g) =>
      o
        .setAngle(g.Angle)
        .setScale(g.Scale)
        .setFlipX(g.dX < 0)
        .setTint((g.Tint >>> 8) & 0xff_ff_ff)
        .setAlpha((g.Tint & 0xff) / 255),
  },
  // uVisualGears.pas:290 feather fades out below 255 ms, egg/note spin
  [TVisualGearType.vgtFeather]: {
    spr: () => TSprite.sprFeather,
    frame: (g) => g.Frame,
    style: (o, g) => o.setAngle(g.Angle).setAlpha(Math.min(1, g.FrameTicks / 255)),
  },
  [TVisualGearType.vgtEgg]: {
    spr: () => TSprite.sprEgg,
    frame: (g) => g.Frame,
    style: (o, g) => o.setAngle(g.Angle).setAlpha((g.Tint & 0xff) / 255),
  },
  [TVisualGearType.vgtNote]: {
    spr: () => TSprite.sprNote,
    frame: (g) => g.Frame,
    style: (o, g) => o.setAngle(g.Angle),
  },
  [TVisualGearType.vgtExplPart]: { spr: () => TSprite.sprExplPart, frame: flip7 },
  [TVisualGearType.vgtExplPart2]: { spr: () => TSprite.sprExplPart2, frame: flip7 },
  [TVisualGearType.vgtDroplet]: {
    spr: () => sdOr(TSprite.sprDroplet, TSprite.sprSDDroplet),
    frame: (g) => g.Frame,
  },
  // uVisualGears.pas:224 centered on X, sprite bottom on the surface (Y is the water line)
  [TVisualGearType.vgtSplash]: {
    spr: () => sdOr(TSprite.sprSplash, TSprite.sprSDSplash),
    frame: (g) => 19 - Math.trunc(g.FrameTicks / g.Timer / 37),
    style: (o, g) => {
      const half = ((50 + 8) * g.Scale) / 2
      o.setScale(g.Scale).setAngle(g.Angle)
      if (g.Angle === 0) o.setY(g.Y - half)
      else o.setX(g.X + half * Math.sign(g.Angle))
    },
  },
  [TVisualGearType.vgtBigExplosion]: {
    spr: () => TSprite.sprBigExplosion,
    frame: () => 0,
    style: (o, g) =>
      o
        .setAngle(g.Angle)
        .setScale(0.85 * (1 - 2 ** ((-10 * g.Timer) / 250)) + 0.4)
        .setAlpha(1 - (g.Timer / 250) ** 4),
  },
  [TVisualGearType.vgtSmokeRing]: {
    spr: () => TSprite.sprSmokeRing,
    frame: () => 0,
    style: (o, g) => o.setAngle(g.Angle).setScale(g.Scale).setAlpha(g.Alpha),
  },
  [TVisualGearType.vgtShell]: {
    spr: () => TSprite.sprShell,
    frame: (g) => g.Frame,
    style: (o, g) => o.setAngle(g.Angle).setAlpha(Math.min(1, g.FrameTicks / 255)),
  },
  [TVisualGearType.vgtBulletHit]: {
    spr: () => TSprite.sprBulletHit,
    frame: (g) => 7 - Math.trunc(g.FrameTicks / 50),
    style: (o, g) => o.setAngle(g.Angle),
  },
  [TVisualGearType.vgtBeeTrace]: {
    spr: () => TSprite.sprBeeTrace,
    frame: (g) => g.Frame,
    style: (o, g, t) =>
      o
        .setAngle((t >> 4) % 360)
        .setAlpha(g.FrameTicks < 0xff ? g.FrameTicks / 2 / 255 : 0x80 / 255),
  },
  [TVisualGearType.vgtChunk]: {
    spr: () => TSprite.sprChunk,
    frame: (g) => g.Frame,
    style: (o, g) => o.setAngle(g.Angle),
  },
  [TVisualGearType.vgtFlake]: {
    spr: () => windSprite(sdOr(TSprite.sprFlake, TSprite.sprSDFlake), flakeL),
    frame: (g) => g.Frame,
    style: (o, g) => o.setAngle(g.Angle).setScale(g.Scale),
  },
  [TVisualGearType.vgtCloud]: {
    spr: () => windSprite(sdOr(TSprite.sprCloud, TSprite.sprSDCloud), cloudL),
    frame: (g) => g.Frame,
    style: (o, g) => o.setScale(g.Scale),
  },
}

function setFrameIfChanged(o: GameObjects.Sprite, frame: number): void {
  if (o.frame !== o.texture.get(frame)) o.setFrame(frame)
}

export class VisualView {
  private readonly shown = new Map<
    TVisualGear,
    GameObjects.Sprite | GameObjects.Text | GameObjects.Container
  >()
  private readonly lines: GameObjects.Graphics
  private readonly live = new Set<TVisualGear>() // reused per-frame sweep set

  private readonly scene: Scene

  constructor(scene: Scene) {
    this.scene = scene
    view.scene = scene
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

  private create(
    g: TVisualGear,
  ): GameObjects.Sprite | GameObjects.Text | GameObjects.Container | null {
    const add = this.scene.add
    switch (g.Kind) {
      case TVisualGearType.vgtExplosion:
        return add.sprite(0, 0, spriteKey(TSprite.sprExplosion50)).setDepth(10)
      case TVisualGearType.vgtSmoke:
        return add.sprite(0, 0, spriteKey(TSprite.sprSmoke)).setDepth(4)
      case TVisualGearType.vgtSmokeTrace:
        return add.sprite(0, 0, spriteKey(TSprite.sprSmokeTrace)).setOrigin(0).setDepth(4)
      case TVisualGearType.vgtSmallDamageTag:
        if (!settings.altDamage) return null
        return add
          .text(0, 0, String(g.State), {
            fontFamily: "sans-serif",
            fontSize: "10px",
            color: css(teamColor(g.Hedgehog?.Team)),
            stroke: "#000",
            strokeThickness: 2,
          })
          .setOrigin(0.5, 1)
          .setDepth(11)
      case TVisualGearType.vgtHealthTag: {
        const color = teamColor(g.Hedgehog?.Team)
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
      case TVisualGearType.vgtSpeechBubble: {
        const key = `speech${g.uid}`
        if (!renderSpeechBubbleTex(this.scene, key, g.Text, g.FrameTicks)) return null
        return add.sprite(0, 0, key).setOrigin(0, 1).setDepth(11)
      }
      case TVisualGearType.vgtAmmo:
        return this.createAmmo(g)
      default:
        return this.createParticle(g)
    }
  }

  // uVisualGears.pas vgtAmmo: crate pickup icon (28x28 dark round rect + ammo sprite), grows and fades
  private createAmmo(g: TVisualGear): GameObjects.Container {
    const bg = this.scene.add
      .graphics()
      .fillStyle(0x0d_0d_0d)
      .fillRoundedRect(-14, -14, 28, 28, 6)
      .lineStyle(2, 0xff_ff_ff)
      .strokeRoundedRect(-13, -13, 26, 26, 5)
    const icon = this.scene.add
      .sprite(
        0,
        0,
        spriteKey(TSprite.sprAMAmmos),
        frameIndex(this.scene, TSprite.sprAMAmmos, g.Frame - 1),
      )
      .setScale(0.9)
    return this.scene.add.container(0, 0, [bg, icon]).setDepth(LAYER_DEPTH[g.Layer] ?? 4)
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
    const key = spriteKey(spr)
    const frame = frameIndex(this.scene, spr, p.frame(g, t))
    if (o.texture.key !== key || o.frame !== o.texture.get(frame)) o.setTexture(key, frame)
    p.style?.(o, g, t)
  }

  private place(g: TVisualGear, o: GameObjects.Sprite): void {
    const sky = g.Kind === TVisualGearType.vgtFlake || g.Kind === TVisualGearType.vgtCloud
    o.setPosition(Math.round(g.X), Math.round(g.Y) + (sky ? skyOffsetOf(this.scene) : 0))
    this.updateParticle(g, o)
    if (g.Kind === TVisualGearType.vgtExplosion)
      setFrameIfChanged(o, frameIndex(this.scene, TSprite.sprExplosion50, g.State))
    else if (g.Kind === TVisualGearType.vgtSmoke)
      setFrameIfChanged(o, frameIndex(this.scene, TSprite.sprSmoke, 7 - g.Frame))
    else if (g.Kind === TVisualGearType.vgtSpeechBubble)
      // uVisualGears.pas:258: hidden until placed, other teams' bubbles at alpha $66
      o.setVisible(g.Angle !== 0).setAlpha(
        g.State === 1 || (g.State === 0 && g.Hedgehog?.Team !== vars.CurrentTeam) ? 0x66 / 255 : 1,
      )
    else if (g.Kind === TVisualGearType.vgtSmokeTrace)
      // uVisualGears.pas: drawn top-left (X/Y already shifted by -16) while State < 8
      setFrameIfChanged(
        o.setVisible(g.State < 8),
        frameIndex(this.scene, TSprite.sprSmokeTrace, Math.min(g.State, 7)),
      )
  }

  update(): void {
    this.drawLines()
    this.live.clear()
    for (const g of VisualGears) {
      this.live.add(g)
      let o = this.shown.get(g)
      if (!o) {
        const made = this.create(g)
        if (!made) continue
        o = made
        this.shown.set(g, o)
      }
      if (g.Kind === TVisualGearType.vgtAmmo)
        (o as GameObjects.Container)
          .setPosition(Math.round(g.X), Math.round(g.Y))
          .setScale(g.Scale)
          .setAlpha(Math.max(0, g.Alpha))
      else this.place(g, o as GameObjects.Sprite)
    }
    for (const [g, o] of this.shown)
      if (!this.live.has(g)) {
        o.destroy()
        this.shown.delete(g)
        if (g.Kind === TVisualGearType.vgtSpeechBubble) this.scene.textures.remove(`speech${g.uid}`)
      }
  }
}

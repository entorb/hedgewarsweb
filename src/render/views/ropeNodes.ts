// Textured rope (uGearsRender.pas:100 DrawRopeLine/DrawRopeLayer): sprRopeNode every cRopeNodeStep px.
// shortcut: cRopeLayers > 1 (depth passes) draws all nodes in one pass.
import type { GameObjects, Scene } from "phaser"
import { themeState } from "../../engine/land/theme.ts"
import { TSprite } from "../../engine/types.ts"
import { frameIndex, spriteKey } from "../assets/spriteStore.ts"

export class RopeNodes {
  private readonly pool: GameObjects.Sprite[] = []

  private readonly scene: Scene

  constructor(scene: Scene) {
    this.scene = scene
  }

  get available(): boolean {
    return this.scene.textures.exists(spriteKey(TSprite.sprRopeNode))
  }

  // pts[0..n): rope polyline from the far hook point to the hog
  draw(pts: readonly { x: number; y: number }[], n: number): void {
    const step = themeState.cRopeNodeStep
    let linesLength = 0
    let ropeLength = step
    let used = 0
    for (let i = 0; i + 1 < n; i++) {
      const a = pts[i] as { x: number; y: number }
      const b = pts[i + 1] as { x: number; y: number }
      const dx = b.x - a.x
      const dy = b.y - a.y
      const len = Math.hypot(dx, dy)
      if (len === 0) continue
      const angle = (Math.atan2(dy, dx) * 180) / Math.PI - 90
      while (ropeLength - linesLength <= len) {
        const t = (ropeLength - linesLength) / len
        const frame = frameIndex(this.scene, TSprite.sprRopeNode, Math.round(ropeLength / step))
        this.node(used++)
          .setPosition(a.x + dx * t, a.y + dy * t)
          .setFrame(frame)
          .setAngle(angle)
        ropeLength += step
      }
      linesLength += len
    }
    for (let i = used; i < this.pool.length; i++)
      (this.pool[i] as GameObjects.Sprite).setVisible(false)
  }

  hide(): void {
    for (const s of this.pool) s.setVisible(false)
  }

  private node(i: number): GameObjects.Sprite {
    let s = this.pool[i]
    if (!s) {
      s = this.scene.add.sprite(0, 0, spriteKey(TSprite.sprRopeNode)).setDepth(4)
      this.pool.push(s)
    }
    return s.setVisible(true)
  }
}

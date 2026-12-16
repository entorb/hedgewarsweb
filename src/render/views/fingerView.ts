import type { GameObjects, Scene } from "phaser"
import { teamColor } from "../../data/teamColor.ts"
import { gstHHDriven } from "../../engine/consts.ts"
import { hwRound } from "../../engine/fixed.ts"
import type { TGear } from "../../engine/gears/gear.ts"
import { TSprite } from "../../engine/types.ts"
import { vars } from "../../engine/variables.ts"
import { frameIndex, queueSprite, spriteKey } from "../assets/spriteStore.ts"

const SCALE = 2 // web addition: the 1x arrow is small
const FADE_MS = 300
const MARGIN = 32 * SCALE // original t = 32
const cInvertTextColorAt = 64 // uConsts.pas

const fingerSprites = [TSprite.sprFingerBack, TSprite.sprFingerBackInv, TSprite.sprFinger]

export const preloadFinger = (scene: Scene): void => {
  for (const s of fingerSprites) queueSprite(scene, s, "")
}

// uRenderUtils.pas IsTooDarkToRead
export const tooDark = (c: number): boolean =>
  !(
    ((c >> 16) & 0xff) >= cInvertTextColorAt ||
    ((c >> 8) & 0xff) >= cInvertTextColorAt ||
    (c & 0xff) >= cInvertTextColorAt
  )

// uGearsRender.pas:258 arrow above the driven hog; fades out when bShowFinger turns false
export class FingerView {
  private readonly back: GameObjects.Sprite
  private readonly front: GameObjects.Sprite
  private alpha = 0

  private readonly scene: Scene

  constructor(scene: Scene) {
    this.scene = scene
    const mk = (): GameObjects.Sprite =>
      scene.add.sprite(0, 0, "__DEFAULT").setDepth(8).setScale(SCALE).setVisible(false)
    this.back = mk()
    this.front = mk()
  }

  // tagTop: world y of the top of the hog's name tag
  update(g: TGear | null, tagTop: number): void {
    const driven = g !== null && (g.State & gstHHDriven) !== 0
    const target = driven && vars.bShowFinger ? 1 : 0
    const step = this.scene.game.loop.delta / FADE_MS
    this.alpha = target > this.alpha ? 1 : Math.max(target, this.alpha - step)
    const vis = this.alpha > 0 && g !== null
    this.back.setVisible(vis)
    this.front.setVisible(vis)
    if (!(vis && g)) return
    const clan = teamColor(g.Hedgehog?.Team)
    const ox = hwRound(g.X)
    const oy = hwRound(g.Y)
    const v = this.scene.cameras.main.worldView
    let tx = Math.min(Math.max(ox, v.left + MARGIN), v.right - MARGIN)
    let ty = Math.min(Math.min(oy - 32, tagTop - 4) - 24 * SCALE, v.bottom - 96 * SCALE)
    // don't overlap with the hog or its tags
    if (ty < v.top + MARGIN) {
      ty =
        Math.abs(tx - ox) < Math.abs(ty - oy)
          ? Math.max(v.top + MARGIN, oy + MARGIN)
          : v.top + MARGIN
    }
    tx = Math.round(tx)
    const angle = (Math.atan2(ty - oy, tx - ox) * 180) / Math.PI + 90
    const frame = Math.trunc(this.scene.time.now / 32) % 16
    const backSpr = tooDark(clan) ? TSprite.sprFingerBackInv : TSprite.sprFingerBack
    this.back
      .setTexture(spriteKey(backSpr), frameIndex(this.scene, backSpr, frame))
      .setPosition(tx, ty)
      .setAngle(angle)
      .setAlpha(this.alpha)
    this.front
      .setTexture(spriteKey(TSprite.sprFinger), frameIndex(this.scene, TSprite.sprFinger, frame))
      .setPosition(tx, ty)
      .setAngle(angle)
      .setTint(clan)
      .setAlpha(this.alpha)
  }
}

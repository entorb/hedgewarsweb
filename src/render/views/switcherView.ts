import type { GameObjects, Scene } from "phaser"
import { teamColor } from "../../data/teamColor.ts"
import { hwRound } from "../../engine/fixed.ts"
import { TGearType, TSprite } from "../../engine/types.ts"
import { vars } from "../../engine/variables.ts"
import { frameIndex, queueSprite, spriteKey } from "../assets/spriteStore.ts"
import { tooDark } from "./fingerView.ts"

// Phaser.TintModes.ADD: Pascal setTintAdd(true), the black glyph takes the tint color
const TINT_ADD = 2

export const preloadSwitcher = (scene: Scene): void => queueSprite(scene, TSprite.sprSwitch, "")

// uGearsRender.pas gtSwitcher: spinning hog-switch arrow above the hog (outline frame 1, clan-colored frame 0)
export class SwitcherView {
  private readonly back: GameObjects.Sprite
  private readonly front: GameObjects.Sprite

  private readonly scene: Scene

  constructor(scene: Scene) {
    this.scene = scene
    const mk = (): GameObjects.Sprite =>
      scene.add.sprite(0, 0, "__DEFAULT").setDepth(8).setVisible(false)
    this.back = mk()
    this.front = mk()
  }

  // tagTop: world y of the top of the hog's name tag
  update(tagTop: number): void {
    const g = vars.CurAmmoGear
    const on = g?.Kind === TGearType.gtSwitcher
    this.back.setVisible(on)
    this.front.setVisible(on)
    if (!(on && g)) return
    const clan = teamColor(g.Hedgehog?.Team)
    const x = hwRound(g.X) + 1
    const y = hwRound(g.Y)
    // with the finger shown it sits above the arrows, so the arrows stay just over the tags
    const ty = vars.bShowFinger ? Math.min(y - 40, tagTop - 24) : y - 40
    const angle = (this.scene.time.now / 5) % 360
    const tex = spriteKey(TSprite.sprSwitch)
    this.back
      .setTexture(tex, frameIndex(this.scene, TSprite.sprSwitch, 1))
      .setPosition(x, ty)
      .setAngle(angle)
      .setTint(tooDark(clan) ? 0xff_ff_ff : 0x00_00_00)
      .setTintMode(TINT_ADD)
    this.front
      .setTexture(tex, frameIndex(this.scene, TSprite.sprSwitch, 0))
      .setPosition(x, ty)
      .setAngle(angle)
      .setTint(clan)
      .setTintMode(TINT_ADD)
  }
}

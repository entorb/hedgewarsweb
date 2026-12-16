import type { GameObjects, Scene } from "phaser"
import { teamColor } from "../../data/teamColor.ts"
import { NoPointX } from "../../engine/consts.ts"
import { TAmmoType, TSprite } from "../../engine/types.ts"
import { vars } from "../../engine/variables.ts"
import { queueSprite, spriteKey } from "../assets/spriteStore.ts"
import { tooDark } from "./fingerView.ts"

const sprites = [
  TSprite.sprTargetP,
  TSprite.sprTargetBee,
  TSprite.sprTargetPBack,
  TSprite.sprTargetPBackInv,
]

export const preloadTargetMark = (scene: Scene): void => {
  for (const s of sprites) queueSprite(scene, s, "")
}

// uWorld.pas:1347 spinning marker at TargetPoint (set by "put", cleared when the attack is done)
export class TargetMark {
  private readonly back: GameObjects.Sprite
  private readonly front: GameObjects.Sprite

  constructor(scene: Scene) {
    const mk = (): GameObjects.Sprite =>
      scene.add.sprite(0, 0, "__DEFAULT").setDepth(7).setVisible(false)
    this.back = mk()
    this.front = mk()
  }

  update(now: number): void {
    const hh = vars.CurrentHedgehog
    const t = vars.TargetPoint
    const show = t.X !== NoPointX && hh !== null && vars.CurrentTeam !== null
    this.back.setVisible(show)
    this.front.setVisible(show)
    if (!(show && hh)) return
    const angle = (now / 8) % 360 // RealTicks shr 3
    const bee = hh.CurAmmoType === TAmmoType.amBee
    this.front.setTexture(spriteKey(bee ? TSprite.sprTargetBee : TSprite.sprTargetP))
    this.front.setPosition(t.X, t.Y).setAngle(angle)
    this.back.setVisible(!bee)
    if (bee) {
      this.front.clearTint()
      return
    }
    const clan = teamColor(hh.Team)
    const backSpr = tooDark(clan) ? TSprite.sprTargetPBackInv : TSprite.sprTargetPBack
    this.back.setTexture(spriteKey(backSpr)).setPosition(t.X, t.Y).setAngle(angle)
    this.front.setTint(clan)
  }
}

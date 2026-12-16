import type { GameObjects, Scene } from "phaser"
import { gfLowGravity } from "../../engine/consts.ts"
import { hwEq } from "../../engine/fixed.ts"
import { _1_5 } from "../../engine/fixedConsts.ts"
import { landState } from "../../engine/land/land.ts"
import { TAmmoType, TSprite } from "../../engine/types.ts"
import { vars } from "../../engine/variables.ts"
import { frameIndex, spriteKey } from "../assets/spriteStore.ts"
import { hudSize } from "./hudSize.ts"

const SIZE = 32
const ICONS = [TAmmoType.amExtraDamage, TAmmoType.amLowGravity, TAmmoType.amLaserSight] as const

// active global effects (uWorld.pas "Indicators for global effects"): at most 3 icons left of the bottom center
export const activeUtilities = (): TAmmoType[] => [
  ...(hwEq(vars.cDamageModifier, _1_5) ? [TAmmoType.amExtraDamage] : []),
  ...(vars.cLowGravity || (landState.GameFlags & gfLowGravity) !== 0
    ? [TAmmoType.amLowGravity]
    : []),
  ...(vars.cLaserSighting ? [TAmmoType.amLaserSight] : []),
]

export class UtilityIcons {
  private readonly bg: GameObjects.Graphics
  private readonly sprites: GameObjects.Sprite[]

  private readonly scene: Scene

  constructor(scene: Scene) {
    this.scene = scene
    this.bg = scene.add.graphics()
    this.sprites = ICONS.map((a) =>
      scene.add
        .sprite(0, 0, spriteKey(TSprite.sprAMAmmos), frameIndex(scene, TSprite.sprAMAmmos, a - 1))
        .setOrigin(0)
        .setScale(0.9)
        .setVisible(false),
    )
  }

  update(): void {
    this.bg.clear()
    for (const s of this.sprites) s.setVisible(false)
    activeUtilities().forEach((a, i) => {
      const x = hudSize(this.scene).width / 2 - 45 + i * (SIZE + 1)
      const y = hudSize(this.scene).height - 51
      this.bg.fillStyle(0x00_00_00, 0.5).fillRoundedRect(x, y, SIZE, SIZE, 6)
      this.sprites[ICONS.indexOf(a as (typeof ICONS)[number])]
        ?.setPosition(x + 1.6, y + 1.6)
        .setVisible(true)
    })
  }
}

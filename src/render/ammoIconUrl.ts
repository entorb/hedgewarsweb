// web addition: ammo sheet frame as a data URL, so HTML buttons can show the selected weapon
import type { Scene } from "phaser"
import { TAmmoType, TSprite } from "../engine/types.ts"
import { frameIndex, spriteKey } from "./spriteStore.ts"

const cache = new Map<TAmmoType, string>()

// "" when no weapon is selected or the sheet is not loaded
export function ammoIconUrl(scene: Scene, ammo: TAmmoType): string {
  if (ammo === TAmmoType.amNothing) return ""
  const hit = cache.get(ammo)
  if (hit !== undefined) return hit
  const key = spriteKey(TSprite.sprAMAmmos)
  if (!scene.textures.exists(key)) return ""
  const frame = scene.textures.getFrame(key, frameIndex(scene, TSprite.sprAMAmmos, ammo - 1))
  const src = frame.source.image as CanvasImageSource
  const canvas = document.createElement("canvas")
  canvas.width = frame.cutWidth
  canvas.height = frame.cutHeight
  canvas
    .getContext("2d")
    ?.drawImage(
      src,
      frame.cutX,
      frame.cutY,
      frame.cutWidth,
      frame.cutHeight,
      0,
      0,
      frame.cutWidth,
      frame.cutHeight,
    )
  const url = canvas.toDataURL()
  cache.set(ammo, url)
  return url
}

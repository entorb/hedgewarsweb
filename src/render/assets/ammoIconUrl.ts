// web addition: ammo sheet frame as a data URL, so HTML buttons can show the selected weapon
import type { Scene } from "phaser"
import { TAmmoType, TSprite } from "../../engine/types.ts"
import { frameIndex, spriteKey } from "./spriteStore.ts"
import { SpritesData } from "./sprites.ts"

const cache = new Map<TAmmoType, string>()

const KEYED = "ammosKeyed"

// web addition: the Ammos sheet has an opaque black background (drawn on the dark ammo menu in the original);
// HUD chip and Fire button use this copy with black faded to transparent, same grid/frame indices
export function keyedAmmoKey(scene: Scene): string {
  const key = spriteKey(TSprite.sprAMAmmos)
  if (scene.textures.exists(KEYED) || !scene.textures.exists(key)) {
    return scene.textures.exists(KEYED) ? KEYED : key
  }
  const src = scene.textures.getFrame(key).source.image as HTMLImageElement
  const { w, h } = SpritesData[TSprite.sprAMAmmos] as (typeof SpritesData)[number]
  const tex = scene.textures.createCanvas(KEYED, src.width, src.height)
  if (!tex) return key
  const ctx = tex.getContext()
  ctx.drawImage(src, 0, 0)
  const img = ctx.getImageData(0, 0, tex.width, tex.height)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const m = Math.max(d[i] as number, d[i + 1] as number, d[i + 2] as number)
    d[i + 3] = Math.min(d[i + 3] as number, m * 10)
  }
  ctx.putImageData(img, 0, 0)
  tex.refresh()
  // row-major grid: frameIndex() maps the column-major sprite frame number to this
  for (let y = 0, n = 0; y + h <= tex.height; y += h) {
    for (let x = 0; x + w <= tex.width; x += w) tex.add(n++, 0, x, y, w, h)
  }
  return KEYED
}

// "" when no weapon is selected or the sheet is not loaded
export function ammoIconUrl(scene: Scene, ammo: TAmmoType): string {
  if (ammo === TAmmoType.amNothing) return ""
  const hit = cache.get(ammo)
  if (hit !== undefined) return hit
  if (!scene.textures.exists(spriteKey(TSprite.sprAMAmmos))) return ""
  const key = keyedAmmoKey(scene)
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

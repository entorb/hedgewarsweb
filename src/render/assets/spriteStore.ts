// Lazy sprite loading from the generated table (render/sprites.ts, port of uStore.pas LoadSprite):
// scenes queue what they draw in preload(), nothing else is fetched.
import type { Scene } from "phaser"
import type { TSprite } from "../../engine/types.ts"
import { TSprite as Spr } from "../../engine/types.ts"
import { type SpritePath, SpritesData } from "./sprites.ts"

const G = "data/Graphics"
const dirs: Record<SpritePath, string> = {
  None: "",
  Graphics: G,
  Hedgehog: `${G}/Hedgehog`,
  AmmoMenu: `${G}/AmmoMenu`,
  Buttons: `${G}/Buttons`,
  SuddenDeath: `${G}/SuddenDeath`,
  CurrTheme: "",
}

// generated enum: values are 0..n in key order
const sprNames = Object.keys(Spr)
export const spriteKey = (spr: TSprite): string => `spr${sprNames[spr]}`

function url(spr: TSprite, theme: string, useAlt: boolean): string {
  const d = SpritesData[spr] as (typeof SpritesData)[number]
  const p = useAlt ? d.alt : d.path
  const dir = p === "CurrTheme" ? `data/Themes/${theme}` : dirs[p]
  return `${dir}/${d.file}.png`
}

// queue one sprite (no-op when loaded): sheet when the table gives a frame size
export function queueSprite(scene: Scene, spr: TSprite, theme: string): void {
  const key = spriteKey(spr)
  if (scene.textures.exists(key)) return
  const d = SpritesData[spr] as (typeof SpritesData)[number]
  const load = (useAlt: boolean): void => {
    const u = url(spr, theme, useAlt)
    if (d.w > 0 && d.h > 0) scene.load.spritesheet(key, u, { frameWidth: d.w, frameHeight: d.h })
    else scene.load.image(key, u)
  }
  load(false)
  if (d.alt !== "None") {
    // theme file missing: retry once from AltPath
    const retry = (file: { key: string }): void => {
      if (file.key !== key) return
      scene.load.off("loaderror", retry)
      load(true)
    }
    scene.load.on("loaderror", retry)
  }
}

// Pascal frames run down the first column, Phaser numbers sprite sheets row-major
export function frameIndex(scene: Scene, spr: TSprite, frame: number): number {
  const d = SpritesData[spr] as (typeof SpritesData)[number]
  const src = scene.textures.get(spriteKey(spr)).source[0]
  if (!src || d.w <= 0 || d.h <= 0) return 0
  const rows = Math.max(1, Math.floor(src.height / d.h))
  const cols = Math.max(1, Math.floor(src.width / d.w))
  // themes may ask for more frames than the image has (flakes = 40 frames, 1 image): wrap like the Pascal draw
  const f = frame % (rows * cols)
  return (f % rows) * cols + Math.trunc(f / rows)
}

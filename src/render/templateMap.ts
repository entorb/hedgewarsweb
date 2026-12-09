// Builds a LandSource for the Game scene: theme PNGs -> engine GenMap (templates) + DrawExplosion.
import type { Scene } from "phaser"
import { GenMap, type TRgbaImage, type TThemeImages } from "../engine/land/genMap.ts"
import { DrawExplosion } from "../engine/land/graphics.ts"
import { landState } from "../engine/land/land.ts"
import { SetRandomSeed } from "../engine/random.ts"
import { TMapGen, TWorldEdge } from "../engine/types.ts"
import type { LandSource } from "./landView.ts"

// Decodes a loaded Phaser texture into the LandView byte order (bytes R,G,B,A).
function readImage(scene: Scene, key: string): TRgbaImage {
  const src = scene.textures.get(key).getSourceImage() as HTMLImageElement | HTMLCanvasElement
  const canvas = document.createElement("canvas")
  canvas.width = src.width
  canvas.height = src.height
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("templateMap: no 2d context")
  ctx.drawImage(src, 0, 0)
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
  return { width: img.width, height: img.height, pixels: new Uint32Array(img.data.buffer) }
}

export function generateTemplateLand(scene: Scene, seed: string): LandSource {
  SetRandomSeed(seed, false)
  landState.cMapGen = TMapGen.mgRandom
  landState.cTemplateFilter = 0
  landState.cFeatureSize = 12
  landState.WorldEdge = TWorldEdge.weNone

  const theme: TThemeImages = {
    LandTex: readImage(scene, "landtex"),
    LandBackTex: readImage(scene, "landbacktex"),
    Border: readImage(scene, "border"),
  }
  GenMap(theme)

  return {
    width: landState.LAND_WIDTH,
    height: landState.LAND_HEIGHT,
    pixels: landState.LandPixels,
    explode: (x, y, radius) => DrawExplosion(x, y, radius),
  }
}

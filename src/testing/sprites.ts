// Node counterpart of render/landLoader.loadPlacementSprites: sprite images the engine reads (girder, teleport mask, spawn flower).
import { join } from "node:path"
import { setSpriteSurface } from "../engine/land/placement.ts"
import { TSprite } from "../engine/types.ts"
import { SpritesData } from "../render/assets/sprites.ts"
import { DATA, mustPng } from "./land.ts"

export const placementSprites = [
  TSprite.sprAmGirder,
  TSprite.sprAmRubber,
  TSprite.sprHHTelepMask,
  TSprite.sprTargetBee,
  TSprite.sprSnow,
  TSprite.sprIceTexture,
  TSprite.sprFrozenAirMine,
]

export function loadPlacementSprites(): void {
  for (const spr of placementSprites) {
    const d = SpritesData[spr] as (typeof SpritesData)[number]
    setSpriteSurface(spr, mustPng(join(DATA, "Graphics", `${d.file}.png`)), d.w, d.h)
  }
}

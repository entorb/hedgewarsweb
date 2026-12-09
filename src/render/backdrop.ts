// Theme backdrop behind/over the land: sky color, Sky.png + horizont.png parallax, water, world edges.
// shortcut: approximates uWorld.DrawWorld (screen-space SkyOffset/HorizontOffset, wave animation,
// SkyL/SkyR side images, clouds/flakes are not ported); upgrade with the HUD/visual gears phase.
import type { GameObjects, Scene } from "phaser"
import type { LandBuild } from "./landLoader.ts"

const key = (theme: string, name: string): string => `theme-${theme}-${name}`

export function preloadBackdrop(scene: Scene, theme: string): void {
  for (const name of ["Sky", "horizont"]) {
    const k = key(theme, name)
    if (!scene.textures.exists(k)) scene.load.image(k, `data/Themes/${theme}/${name}.png`)
  }
}

const cWaveHeight = 32 // uVariables.pas

// uWorld.pas:1181 parallax factors 3/8 (sky) and 3/5 (horizon) of the camera scroll
function layer(scene: Scene, land: LandBuild, name: string, factor: number): void {
  const k = key(land.theme, name)
  if (!scene.textures.exists(k)) return
  const h = scene.textures.get(k).getSourceImage().height
  const w = land.width * 4
  scene.add
    .tileSprite(-land.width * 1.5, land.height + cWaveHeight, w, h, k)
    .setOrigin(0, 1)
    .setScrollFactor(factor, 1)
    .setDepth(-10 + factor)
}

// returns the water layer, drawn for land.waterLine (move it by the cWaterLine delta)
export function addBackdrop(scene: Scene, land: LandBuild): GameObjects.Graphics {
  scene.cameras.main.setBackgroundColor(land.sky)
  layer(scene, land, "Sky", 3 / 8)
  layer(scene, land, "horizont", 3 / 5)

  // water from cWaterLine down, top color at the surface (uWorld.DrawWater)
  const depth = land.height
  const water = scene.add.graphics().setDepth(9)
  water.fillGradientStyle(
    land.waterTop,
    land.waterTop,
    land.waterBottom,
    land.waterBottom,
    land.waterOpacity,
  )
  water.fillRect(-land.width * 2, land.waterLine, land.width * 5, depth)

  if (land.worldEdge) {
    const edge = scene.add.graphics().setDepth(4)
    edge.lineStyle(4, 0xff_ff_ff, 0.5)
    edge.lineBetween(land.leftX, 0, land.leftX, land.waterLine)
    edge.lineBetween(land.rightX, 0, land.rightX, land.waterLine)
  }
  return water
}

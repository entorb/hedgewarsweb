// Port of uLand.pas GenMap: generates or loads Land, textures it, adds borders and objects.
import {
  cBorderWidth,
  gfBorder,
  gfBottomBorder,
  gfDisableGirders,
  gfDivideTeams,
  lfIndestructible,
  rqBlurryLand,
} from "../consts.ts"
import { TMapGen, TWorldEdge } from "../types.ts"
import { GenMaze } from "./genMaze.ts"
import { GenPerlin } from "./genPerlin.ts"
import { GenTemplated, SelectTemplate } from "./genTemplated.ts"
import { setLandBackSurface } from "./graphics.ts"
import { InitWorldEdges, landState, pixelIndex, ResizeLand } from "./land.ts"
import { black, GenLandSurface, yellow } from "./landSurface.ts"
import {
  LoadMap,
  LoadMask,
  MakeFortsMap,
  MakeFortsPreview,
  type TFortsInput,
  type TImageMap,
} from "./mapLoad.ts"
import { AddObjects } from "./objects.ts"
import { PrettifyAlpha2D } from "./surface.ts"
import { EdgeTemplates, type TEdgeTemplate } from "./templates.ts"
import { LoadThemeConfig, type TThemeData } from "./theme.ts"

// What GenMap needs besides the theme: an image map (cPathz[ptMapCurrent]) or the forts of the clans.
export interface TMapSource {
  map?: TImageMap
  forts?: TFortsInput<unknown>
}

// uLand.pas:752
function DrawBottomBorder(): void {
  const s = landState
  const { Land, LandPixels, LAND_WIDTH, leftX, rightX } = s
  for (let w = 0; w < 24; w++) {
    for (let x = leftX; x <= rightX; x++) {
      const y = s.cWaterLine - 1 - w
      Land[y * LAND_WIDTH + x] = lfIndestructible
      LandPixels[pixelIndex(x, y)] = (x + y) % 32 < 16 ? black : yellow
    }
  }
}

// uLand.pas:811 check for land near top
function detectBorder(): void {
  const s = landState
  if ((s.GameFlags & gfBorder) !== 0) {
    s.hasBorder = true
    return
  }
  let c = 0
  for (let y = s.topY; y <= Math.min(s.topY + 5, s.LAND_HEIGHT - 1); y++) {
    for (let x = s.leftX; x <= s.rightX; x++) {
      if (s.Land[y * s.LAND_WIDTH + x] === 0) continue
      c++
      if (c > s.LAND_WIDTH / 2) {
        s.hasBorder = true
        return
      }
    }
  }
}

const fillIndestructible = (x0: number, x1: number, y0: number, y1: number): void => {
  const { Land, LAND_WIDTH } = landState
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) Land[y * LAND_WIDTH + x] = lfIndestructible
  }
}

// uLand.pas:830 make land beyond the border indestructible
function makeOutsideIndestructible(): void {
  const s = landState
  const { LAND_WIDTH, LAND_HEIGHT, topY, leftX, rightX } = s
  if (s.WorldEdge === TWorldEdge.weNone) {
    fillIndestructible(0, LAND_WIDTH - 1, 0, topY - 1)
    fillIndestructible(0, leftX - 1, 0, LAND_HEIGHT - 1)
    fillIndestructible(rightX + 1, LAND_WIDTH - 1, 0, LAND_HEIGHT - 1)
  } else if (topY > 0) {
    fillIndestructible(0, LAND_WIDTH - 1, 0, topY - 1)
  }
}

// uLand.pas:848
function paintSideBorders(w: number): void {
  const s = landState
  const { Land, LandPixels, LAND_WIDTH, LAND_HEIGHT, topY, leftX, rightX } = s
  for (let y = topY; y < LAND_HEIGHT; y++) {
    Land[y * LAND_WIDTH + leftX + w] = lfIndestructible
    Land[y * LAND_WIDTH + rightX - w] = lfIndestructible
    LandPixels[pixelIndex(leftX + w, y)] = (y + leftX + w) % 32 < 16 ? black : yellow
    LandPixels[pixelIndex(rightX - w, y)] = (y + rightX - w) % 32 < 16 ? black : yellow
  }
}

// uLand.pas:858
function paintTopBorder(w: number): void {
  const s = landState
  const { Land, LandPixels, LAND_WIDTH, topY, leftX, rightX } = s
  for (let x = leftX; x <= rightX; x++) {
    Land[(topY + w) * LAND_WIDTH + x] = lfIndestructible
    LandPixels[pixelIndex(x, topY + w)] = (topY + x + w) % 32 < 16 ? black : yellow
  }
}

// uLand.pas:846 black and yellow stripes on the left/right/top border
function paintBorderStripes(): void {
  const s = landState
  for (let w = 0; w < cBorderWidth; w++) {
    if (s.WorldEdge !== TWorldEdge.weBounce && s.WorldEdge !== TWorldEdge.weWrap)
      paintSideBorders(w)
    paintTopBorder(w)
  }
}

// uLand.pas:1085 initModule: Pascal starts each game in a fresh process
function initLandModule(): void {
  const s = landState
  s.LAND_WIDTH = 0
  s.LAND_HEIGHT = 0
  s.MaxHedgehogs = 0
  s.hasGirders = false
  s.disableLandBack = false
  setLandBackSurface(null)
}

// uLand.pas:796-804 generated land
function generateLand(src: TMapSource): void {
  const s = landState
  switch (s.cMapGen) {
    case TMapGen.mgRandom:
      GenTemplated(EdgeTemplates[SelectTemplate()] as TEdgeTemplate)
      break
    case TMapGen.mgMaze:
      ResizeLand(4096, 2048)
      GenMaze()
      break
    case TMapGen.mgPerlin:
      ResizeLand(4096, 2048)
      GenPerlin()
      break
    case TMapGen.mgForts:
      if (!src.forts) throw new Error("GenMap: forts map without clans")
      s.GameFlags |= gfDivideTeams
      MakeFortsMap(src.forts, true)
      break
    default:
      // shortcut: mgDrawn needs the frontend's drawn map data (uLandPainted), no editor yet
      throw new Error(`GenMap: unsupported mapgen ${s.cMapGen}`)
  }
}

// uLand.pas:1006 GenPreviewAlpha, generation part (the frontend scales Land down itself)
export function GenPreview(): void {
  initLandModule()
  if (landState.cMapGen === TMapGen.mgForts) MakeFortsPreview()
  else generateLand({})
}

// uLand.pas:772 GenMap, land source part
function makeLand(theme: TThemeData, src: TMapSource, maskOnly: boolean): void {
  if (!src.map) {
    generateLand(src)
    if (landState.cMapGen !== TMapGen.mgForts) GenLandSurface(theme)
  } else if (maskOnly) {
    LoadMask(src.map, theme.LandBackTex)
    GenLandSurface(theme, true)
  } else {
    LoadMap(src.map, theme.LandBackTex)
  }
}

// uLand.pas:772
export function GenMap(theme: TThemeData, src: TMapSource = {}): void {
  const s = landState
  s.hasBorder = false
  initLandModule()
  LoadThemeConfig(theme)

  const imageMap = src.map
  const maskOnly = imageMap !== undefined && !imageMap.map && imageMap.mask !== undefined
  makeLand(theme, src, maskOnly)

  detectBorder()

  if (s.hasBorder) {
    makeOutsideIndestructible()
    paintBorderStripes()
  }

  if ((s.GameFlags & gfBottomBorder) !== 0) DrawBottomBorder()

  if ((s.GameFlags & gfDisableGirders) !== 0) s.hasGirders = false

  if (s.cMapGen !== TMapGen.mgForts && (maskOnly || !imageMap)) AddObjects(theme.Girder)

  // uLand.pas:42 PrettifyLandAlpha
  const half = (s.cReducedQuality & rqBlurryLand) !== 0
  PrettifyAlpha2D(
    s.LandPixels,
    half ? s.LAND_HEIGHT >> 1 : s.LAND_HEIGHT,
    half ? s.LAND_WIDTH >> 1 : s.LAND_WIDTH,
  )

  // adjust world edges for borderless maps
  if (s.WorldEdge !== TWorldEdge.weNone && !s.hasBorder) InitWorldEdges()
}

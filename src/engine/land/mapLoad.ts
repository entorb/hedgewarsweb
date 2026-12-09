// Port of uLand.pas image maps (LoadMap, LoadMask, LoadMapConfig) and forts (MakeFortsMap, MakeFortsPreview).
import { lfBasic } from "../consts.ts"
import { GetRandom } from "../random.ts"
import { TWorldEdge } from "../types.ts"
import { setLandBackSurface } from "./graphics.ts"
import { landState, ResizeLand } from "./land.ts"
import { BlitImageAndGenerateCollisionInfo, SetLand } from "./objects.ts"
import type { TRgbaImage } from "./surface.ts"

// cPathz[ptMapCurrent] content: Maps/<name>/map.png, mask.png, map.cfg
export interface TImageMap {
  map?: TRgbaImage
  mask?: TRgbaImage
  cfg?: string
}

// Pascal Val: decimal or $hex, 0 on error
const pascalVal = (v: string): number =>
  (v.startsWith("$") ? Number.parseInt(v.slice(1), 16) : Number.parseInt(v, 10)) || 0

// uLand.pas:629 second line of map.cfg is the hedgehog limit
function LoadMapConfig(cfg: string | undefined): void {
  const s = landState
  if (cfg !== undefined) {
    const lines = cfg.split("\n")
    // Pascal reads a second line only if it is not at EOF after the first
    if (lines.length > 1) s.MaxHedgehogs = pascalVal((lines[1] ?? "").trim())
  }
  if (s.MaxHedgehogs === 0) s.MaxHedgehogs = 18
}

const centerPlayArea = (w: number, h: number): void => {
  const s = landState
  s.playHeight = h
  s.playWidth = w
  s.leftX = Math.trunc((s.LAND_WIDTH - w) / 2)
  s.rightX = w + Math.trunc((s.LAND_WIDTH - w) / 2) - 1
  s.topY = s.LAND_HEIGHT - h
}

// uLand.pas:655 Land from mask.png colors (SetLand), overriding the map image collision
export function LoadMask(map: TImageMap, LandBackTex: TRgbaImage | undefined): void {
  const s = landState
  const mask = map.mask
  if (!mask) return
  if (s.LAND_WIDTH === 0) {
    LoadMapConfig(map.cfg)
    ResizeLand(mask.width, mask.height)
    centerPlayArea(mask.width, mask.height)
  }
  // Pascal writes out of bounds here; a mask larger than the land would wrap into other rows
  if (mask.width > s.LAND_WIDTH || mask.height > s.LAND_HEIGHT)
    throw new Error("LoadMask: mask.png larger than the map")
  s.disableLandBack = true
  const cpX = Math.trunc((s.LAND_WIDTH - mask.width) / 2)
  const cpY = s.LAND_HEIGHT - mask.height
  const { Land, LAND_WIDTH } = s
  for (let y = 0; y < mask.height; y++) {
    for (let x = 0; x < mask.width; x++) {
      const v = SetLand(mask.pixels[y * mask.width + x] as number)
      if (v !== null) Land[(cpY + y) * LAND_WIDTH + cpX + x] = v
    }
  }
  if (!s.disableLandBack) setLandBackSurface(LandBackTex ?? null)
}

// uLand.pas:711
export function LoadMap(map: TImageMap, LandBackTex: TRgbaImage | undefined): void {
  const s = landState
  const img = map.map
  if (!img) throw new Error("LoadMap: map.png missing")
  ResizeLand(img.width, img.height)
  LoadMapConfig(map.cfg)
  centerPlayArea(img.width, img.height)
  BlitImageAndGenerateCollisionInfo(
    Math.trunc((s.LAND_WIDTH - img.width) / 2),
    s.LAND_HEIGHT - img.height,
    img,
  )
  LoadMask(map, LandBackTex)
}

// what MakeFortsMap needs from the teams (uTeams SpawnClansArray, Teams[0]^.FortName)
export interface TFortsInput<T> {
  SpawnClansArray: T[]
  ClansCount: number
  fortName: (clan: T) => string
  // Forts/<name>L.png and the optional <name>R.png, keyed "<name>L" / "<name>R"
  images: ReadonlyMap<string, TRgbaImage>
}

// uLand.pas:554
export function MakeFortsMap<T>(forts: TFortsInput<T>, isFortsGen: boolean): void {
  const s = landState
  const { SpawnClansArray, ClansCount } = forts
  // make the gaps between forts adjustable if fort map was selected
  const sectionWidth = isFortsGen ? 1024 + 60 + 20 * s.cFeatureSize : 1024 * 300

  // mix up spawn/fort order of clans
  for (let i = 0; i < ClansCount; i++) {
    const t = GetRandom(ClansCount)
    const p = GetRandom(ClansCount)
    if (t !== p)
      [SpawnClansArray[t], SpawnClansArray[p]] = [SpawnClansArray[p] as T, SpawnClansArray[t] as T]
  }

  s.playWidth = sectionWidth * ClansCount
  ResizeLand(s.playWidth, 2048)
  // a fort's playable area is 3072x1200; the extra height avoids triggering the border
  s.playHeight = 1200
  s.leftX = Math.trunc((s.LAND_WIDTH - s.playWidth) / 2)
  s.rightX = s.playWidth + Math.trunc((s.LAND_WIDTH - s.playWidth) / 2) - 1
  s.topY = s.LAND_HEIGHT - s.playHeight

  for (let i = 0; i < ClansCount; i++) {
    // face in random direction, first/last fort faces inwards
    let mirror = GetRandom(2) === 0
    if (s.WorldEdge !== TWorldEdge.weWrap || ClansCount === 2)
      mirror = i !== 0 && (mirror || i === ClansCount - 1)
    placeFort(forts.images, forts.fortName(SpawnClansArray[i] as T), mirror, [
      s.leftX + sectionWidth * i,
      sectionWidth,
    ])
  }
}

// uLand.pas:554 MakeFortsMap, one fort centered in its section; no R image: mirror the L one
function placeFort(
  images: ReadonlyMap<string, TRgbaImage>,
  name: string,
  mirror: boolean,
  [sectionX, sectionWidth]: readonly [number, number],
): void {
  const right = mirror ? images.get(`${name}R`) : undefined
  const img = right ?? images.get(`${name}L`)
  if (!img) throw new Error(`MakeFortsMap: fort ${name}L missing`)
  const x = sectionX + Math.trunc((sectionWidth - img.width) / 2)
  BlitImageAndGenerateCollisionInfo(x, landState.LAND_HEIGHT - img.height, img, {
    Flip: mirror && !right,
  })
}

// uLand.pas:502 two stylized forts per side for the map preview
export function MakeFortsPreview(): void {
  const s = landState
  const fortHeight = 960
  const fortWidth = 704
  const bmHeight = 53
  const bmWidth = 64
  ResizeLand(4096, 2048)
  const { Land, LAND_WIDTH } = s
  const lastX = LAND_WIDTH - 1
  const gap = 1024 - fortWidth + 60 + 20 * s.cFeatureSize
  const h2 = s.LAND_HEIGHT - 1
  const h1 = h2 - fortHeight
  let w2 = Math.trunc((LAND_WIDTH - gap) / 2)
  let w1 = w2 - fortWidth
  const wbm = h1 + bmHeight
  const set = (y: number, x: number): void => {
    Land[y * LAND_WIDTH + x] = lfBasic
    Land[y * LAND_WIDTH + lastX - x] = lfBasic
  }
  const fill = (x0: number, x1: number, skip: (y: number, x: number) => boolean): void => {
    for (let y = h1; y <= h2; y++) for (let x = x0; x <= x1; x++) if (!skip(y, x)) set(y, x)
  }
  // generate 2 forts in center
  const inner0 = w1
  fill(w1, w2, (y, x) => x % 4 === 0 || (y <= wbm && (x - inner0) % (bmWidth * 2) >= bmWidth))
  w2 = w1 - gap
  w1 = Math.max(0, w2 - fortWidth)
  const bmref = w2 + bmWidth
  // align battlement on inner edge, because real outer edge could be offscreen
  fill(
    w1,
    w2,
    (y, x) =>
      (y - x) % 2 !== 0 || (y <= wbm && (LAND_WIDTH + x - bmref) % (bmWidth * 2) >= bmWidth),
  )
}

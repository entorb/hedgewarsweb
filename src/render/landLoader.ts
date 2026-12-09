// Loads theme/map/fort PNGs for the engine (uLandObjects/uLand file IO) and runs GenMap.
import { type GameSetup, gameFlags } from "../data/gameConfig.ts"
import { rqBlurryLand } from "../engine/consts.ts"
import { GenMap, type TMapSource } from "../engine/land/genMap.ts"
import { DrawExplosion } from "../engine/land/graphics.ts"
import { landState } from "../engine/land/land.ts"
import type { TImageMap } from "../engine/land/mapLoad.ts"
import type { TRgbaImage } from "../engine/land/surface.ts"
import { type TThemeData, themeImageNames, themeState } from "../engine/land/theme.ts"
import { SetRandomSeed } from "../engine/random.ts"
import { TMapGen, TWorldEdge } from "../engine/types.ts"
import type { LandSource } from "./landView.ts"

const DATA = "data"

// undefined only for absent files; network errors and other failures reject
async function fetchOk(url: string): Promise<Response | undefined> {
  const res = await fetch(url)
  if (res.status === 404) return undefined
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  // the dev server answers missing files with index.html
  return (res.headers.get("Content-Type") ?? "").startsWith("text/html") ? undefined : res
}

// PNG → LandPixels byte order. shortcut: canvas premultiplies alpha, so RGB of translucent pixels
// may differ by rounding from SDL_image (visual only; Land uses alpha != 0 and opaque masks).
export async function loadPng(url: string): Promise<TRgbaImage | undefined> {
  const res = await fetchOk(url)
  if (!res) return undefined
  const bmp = await createImageBitmap(await res.blob(), {
    premultiplyAlpha: "none",
    colorSpaceConversion: "none",
  })
  try {
    const canvas = new OffscreenCanvas(bmp.width, bmp.height)
    const ctx = canvas.getContext("2d")
    if (!ctx) throw new Error("loadPng: no 2d context")
    ctx.drawImage(bmp, 0, 0)
    const img = ctx.getImageData(0, 0, bmp.width, bmp.height)
    return { width: img.width, height: img.height, pixels: new Uint32Array(img.data.buffer) }
  } finally {
    bmp.close()
  }
}

const fetchText = async (url: string): Promise<string | undefined> => (await fetchOk(url))?.text()

async function mustPng(url: string): Promise<TRgbaImage> {
  const img = await loadPng(url)
  if (!img) throw new Error(`missing ${url}`)
  return img
}

// uStore.LoadDataImage(ptCurrTheme, …) for everything GenMap needs
export async function loadTheme(name: string): Promise<TThemeData> {
  const dir = `${DATA}/Themes/${name}`
  const cfg = (await fetchText(`${dir}/theme.cfg`)) ?? ""
  const { required, optional } = themeImageNames(cfg)
  const images = new Map<string, TRgbaImage>()
  const put = async (n: string, must: boolean): Promise<void> => {
    const img = must ? await mustPng(`${dir}/${n}.png`) : await loadPng(`${dir}/${n}.png`)
    if (img) images.set(n, img)
  }
  const [LandTex, LandBackTex, Border, Girder] = await Promise.all([
    mustPng(`${dir}/LandTex.png`),
    loadPng(`${dir}/LandBackTex.png`),
    loadPng(`${dir}/Border.png`),
    loadPng(`${dir}/Girder.png`).then((g) => g ?? mustPng(`${DATA}/Graphics/Girder.png`)),
    ...required.map((n) => put(n, true)),
    ...optional.map((n) => put(n, false)),
  ])
  return { LandTex, LandBackTex, Border, Girder, cfg, images }
}

async function loadImageMap(name: string): Promise<TImageMap> {
  const dir = `${DATA}/Maps/${name}`
  const [map, mask, cfg] = await Promise.all([
    loadPng(`${dir}/map.png`),
    loadPng(`${dir}/mask.png`),
    fetchText(`${dir}/map.cfg`),
  ])
  return { map, mask, cfg }
}

// uTeams: teams of one color form a clan; clan order = first appearance (SpawnClansArray)
async function loadForts(setup: GameSetup): Promise<TMapSource["forts"]> {
  const byColor = new Map<number, string>()
  for (const t of setup.teams) if (!byColor.has(t.color)) byColor.set(t.color, t.team.fort)
  // shortcut: clans as fort names; the engine's own SpawnClansArray takes over with game init
  const clans = [...byColor.values()]
  const images = new Map<string, TRgbaImage>()
  await Promise.all(
    clans.flatMap((f) => [
      mustPng(`${DATA}/Forts/${f}L.png`).then((img) => images.set(`${f}L`, img)),
      loadPng(`${DATA}/Forts/${f}R.png`).then((img) => img && images.set(`${f}R`, img)),
    ]),
  )
  return { SpawnClansArray: clans, ClansCount: clans.length, fortName: (c) => c as string, images }
}

// engine globals from the setup (the Qt frontend's e$… commands, see data/gameConfig.ts)
function applySetup(setup: GameSetup, halfRes: boolean): void {
  const { map, scheme } = setup
  const s = landState
  s.cMapGen = map.mapgen
  // e$maze_size is sent after e$template_filter and sets the same variable (uCommandHandlers.pas:966)
  s.cTemplateFilter =
    map.mapgen === TMapGen.mgMaze || map.mapgen === TMapGen.mgPerlin
      ? map.mazeSize
      : map.templateFilter
  s.cFeatureSize = map.featureSize
  s.WorldEdge = scheme.worldedge as TWorldEdge
  s.GameFlags = gameFlags(scheme)
  s.cReducedQuality = halfRes ? rqBlurryLand : 0
}

export interface LandBuild extends LandSource {
  theme: string
}

// ?seed= in the URL overrides the setup seed (debugging, AGENTS.md)
export async function buildLand(setup: GameSetup, halfRes: boolean): Promise<LandBuild> {
  const themeName = setup.map.theme
  const imageMap = setup.map.map
  const [theme, map, forts] = await Promise.all([
    loadTheme(themeName),
    imageMap ? loadImageMap(imageMap) : undefined,
    setup.map.mapgen === TMapGen.mgForts && !imageMap ? loadForts(setup) : undefined,
  ])
  // eseed → chSetSeed (uCommandHandlers.pas:569) drops the part after "|"
  SetRandomSeed(new URLSearchParams(location.search).get("seed") ?? setup.map.seed, true)
  applySetup(setup, halfRes)
  GenMap(theme, { map, forts })
  const s = landState
  const scale = (s.cReducedQuality & rqBlurryLand) === 0 ? 1 : 2
  const water = (c: { r: number; g: number; b: number } | undefined): number =>
    c ? (c.r << 16) | (c.g << 8) | c.b : 0
  return {
    theme: themeName,
    width: s.LAND_WIDTH,
    height: s.LAND_HEIGHT,
    pixels: s.LandPixels,
    pixelScale: scale,
    explode: (x, y, radius) => DrawExplosion(x, y, radius),
    sky: water(themeState.SkyColor),
    waterTop: water(themeState.WaterColorArray[1]),
    waterBottom: water(themeState.WaterColorArray[0]),
    waterOpacity: themeState.WaterOpacity / 255,
    waterLine: s.cWaterLine,
    leftX: s.leftX,
    rightX: s.rightX,
    worldEdge: s.WorldEdge !== TWorldEdge.weNone && !s.hasBorder,
  }
}

// Loads theme/map/fort PNGs for the engine (uLandObjects/uLand file IO) and runs GenMap.
import { type GameSetup, gameFlags } from "../../data/gameConfig.ts"
import { rqBlurryLand } from "../../engine/consts.ts"
import { GenMap, type TMapSource } from "../../engine/land/genMap.ts"
import { DrawExplosion } from "../../engine/land/graphics.ts"
import { landState } from "../../engine/land/land.ts"
import type { TImageMap } from "../../engine/land/mapLoad.ts"
import { setSpriteSurface } from "../../engine/land/placement.ts"
import type { TRgbaImage } from "../../engine/land/surface.ts"
import { type TThemeData, themeImageNames, themeState } from "../../engine/land/theme.ts"
import { SetRandomSeed } from "../../engine/random.ts"
import { TMapGen, TSprite, TWorldEdge } from "../../engine/types.ts"
import type { LandSource } from "../views/landView.ts"
import { SpritesData } from "./sprites.ts"

const DATA = "data"

// undefined only for absent files; network errors and other failures reject
async function fetchOk(url: string): Promise<Response | undefined> {
  const res = await fetch(url)
  if (res.status === 404) return undefined
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  // the dev server answers missing files with index.html
  return (res.headers.get("Content-Type") ?? "").startsWith("text/html") ? undefined : res
}

// A 2D canvas premultiplies alpha (lossy RGB of translucent pixels); a WebGL texture keeps the
// decoded RGBA bytes exactly, so read them back through a framebuffer. One shared context.
let glCanvas: OffscreenCanvas | undefined
function readRgba(bmp: ImageBitmap): TRgbaImage {
  glCanvas ??= new OffscreenCanvas(1, 1)
  const gl = glCanvas.getContext("webgl2", { premultipliedAlpha: false })
  if (!gl) throw new Error("loadPng: no webgl2 context")
  const { width, height } = bmp
  const tex = gl.createTexture()
  const fbo = gl.createFramebuffer()
  try {
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp)
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    const bytes = new Uint8Array(width * height * 4)
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
    // no FLIP_Y upload: texture row 0 is the image's top row, so readPixels is already top-down
    return { width, height, pixels: new Uint32Array(bytes.buffer) }
  } finally {
    gl.deleteFramebuffer(fbo)
    gl.deleteTexture(tex)
  }
}

// PNG → LandPixels byte order (exact RGBA, like SDL_image).
export async function loadPng(url: string): Promise<TRgbaImage | undefined> {
  const res = await fetchOk(url)
  if (!res) return undefined
  const bmp = await createImageBitmap(await res.blob(), {
    premultiplyAlpha: "none",
    colorSpaceConversion: "none",
  })
  try {
    return readRgba(bmp)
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

// sprite images the engine reads (girder, rubber, teleport mask, spawn flower, land gun snow)
async function loadPlacementSprites(themeName: string): Promise<void> {
  for (const spr of [
    TSprite.sprAmGirder,
    TSprite.sprAmRubber,
    TSprite.sprHHTelepMask,
    TSprite.sprTargetBee,
    TSprite.sprSnow,
    TSprite.sprIceTexture,
    TSprite.sprFrozenAirMine,
  ]) {
    const d = SpritesData[spr] as (typeof SpritesData)[number]
    const themed =
      d.path === "CurrTheme"
        ? await loadPng(`${DATA}/Themes/${themeName}/${d.file}.png`) // NOSONAR
        : undefined
    const img = themed ?? (await mustPng(`${DATA}/Graphics/${d.file}.png`)) // NOSONAR
    setSpriteSurface(spr, img, d.w, d.h)
  }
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
  // optional Sky/horizont side images the theme ships (SkyL, SkyR, horizontL, horizontR)
  sideImages: string[]
}

// probe once so the Phaser loader never requests missing files
async function findSideImages(theme: string): Promise<string[]> {
  const names = ["SkyL", "SkyR", "horizontL", "horizontR"]
  const found = await Promise.all(
    names.map(async (n) => ((await fetchOk(`${DATA}/Themes/${theme}/${n}.png`)) ? n : "")),
  )
  return found.filter(Boolean)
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
  await loadPlacementSprites(themeName)
  const s = landState
  const scale = (s.cReducedQuality & rqBlurryLand) === 0 ? 1 : 2
  const water = (c: { r: number; g: number; b: number } | undefined): number =>
    c ? (c.r << 16) | (c.g << 8) | c.b : 0
  return {
    theme: themeName,
    sideImages: await findSideImages(themeName),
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

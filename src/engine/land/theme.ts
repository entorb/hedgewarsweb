// Port of uLandObjects.ReadThemeInfo/LoadThemeConfig: theme.cfg → theme globals + object/spray tables.
// The engine does no file IO: theme.cfg text and the decoded PNGs come in via TThemeData.
// shortcut: GrayScale (3D anaglyph) recoloring is not ported, add it with stereo rendering.
import { setExplosionBorderColor } from "./graphics.ts"
import type { TRgbaImage } from "./surface.ts"
import type { TSDL_Rect } from "./templates.ts"

// uLandObjects.pas:41
export const MAXOBJECTRECTS = 16
export const MAXTHEMEOBJECTS = 32
const MAXROPELAYERS = 16 // uConsts.pas

export interface TSDL_Color /* NOSONAR */ {
  r: number
  g: number
  b: number
  a: number
}

// uLandObjects.pas:48
export interface TThemeObjectOverlay {
  Position: { x: number; y: number }
  Surf: TRgbaImage
  Width: number
  Height: number
}

// uLandObjects.pas:53
export interface TThemeObject {
  Name: string
  Surf: TRgbaImage
  Mask: TRgbaImage | null
  inland: TSDL_Rect[]
  outland: TSDL_Rect[]
  anchors: TSDL_Rect[]
  overlays: TThemeObjectOverlay[]
  Width: number
  Height: number
  Maxcnt: number
}

// uLandObjects.pas:70
export interface TSprayObject {
  Surf: TRgbaImage
  Width: number
  Height: number
  Maxcnt: number
}

// Everything a theme brings to map generation. Image names are theme.cfg names without ".png".
export interface TThemeData {
  LandTex: TRgbaImage
  LandBackTex?: TRgbaImage
  Border?: TRgbaImage
  // theme Girder.png, else Graphics/Girder.png (LoadDataImageAltPath)
  Girder?: TRgbaImage
  cfg?: string
  images?: ReadonlyMap<string, TRgbaImage>
}

// uVariables.pas theme globals set by ReadThemeInfo (defaults from uVariables.initModule)
const waterColors = (bottom: TSDL_Color, top: TSDL_Color): TSDL_Color[] =>
  Array.from({ length: 8 }, (_, i) => ({ ...(i % 2 === 0 ? bottom : top) }))

const defaults = () => ({
  SkyColor: { r: 0, g: 0, b: 0, a: 0 } as TSDL_Color,
  SDTint: { r: 0x80, g: 0x80, b: 0x80, a: 0xff } as TSDL_Color,
  WaterColorArray: waterColors({ r: 52, g: 60, b: 125, a: 255 }, { r: 84, g: 92, b: 157, a: 255 }),
  SDWaterColorArray: waterColors(
    { r: 150, g: 112, b: 169, a: 255 },
    { r: 182, g: 144, b: 201, a: 255 },
  ),
  WaterOpacity: 0x80,
  SDWaterOpacity: 0x80,
  MusicFN: "",
  SDMusicFN: "",
  FallbackMusicFN: "",
  FallbackSDMusicFN: "",
  // raw theme.cfg value; Pascal scales it by cScreenSpace div 4096 (view's job)
  cCloudsNumber: 9,
  cSDCloudsNumber: 9,
  watFrames: 1,
  watFrameTicks: 0,
  watMove: 100,
  watSDFrames: 1,
  watSDFrameTicks: 0,
  watSDMove: 100,
  vobCount: 0,
  vobFramesCount: 4,
  vobFrameTicks: 0,
  vobVelocity: 10,
  vobFallSpeed: 100,
  // raw; Pascal default is 30 * cScreenSpace div LAND_WIDTH (view's job)
  vobSDCount: 30,
  vobSDFramesCount: 4,
  vobSDFrameTicks: 0,
  vobSDVelocity: 15,
  vobSDFallSpeed: 250,
  cFlattenFlakes: false,
  cFlattenClouds: false,
  cIce: false,
  cSnow: false,
  cRopeNodeStep: 4,
  cRopeLayers: 1,
  ThemeObjects: [] as TThemeObject[],
  SprayObjects: [] as TSprayObject[],
})

export type TThemeState = ReturnType<typeof defaults>

export const themeState: TThemeState = defaults()

// uUtils.StrToInt (FPC Val): decimal, or hex with a $ prefix (Beach uses `$93`)
const int = (v: string | undefined): number => {
  const t = (v ?? "").trim()
  const neg = t.startsWith("-")
  const body = neg ? t.slice(1) : t
  const n = body.startsWith("$") ? Number.parseInt(body.slice(1), 16) : Number.parseInt(body, 10)
  if (Number.isNaN(n)) throw new Error(`theme.cfg: bad number '${v}'`)
  return neg ? 0 - n : n
}

const color = (v: string[], a = 0xff): TSDL_Color => ({
  r: int(v[0]),
  g: int(v[1]),
  b: int(v[2]),
  a,
})

// uLandObjects.pas:687 x, y, w, h
function ReadRect(v: string[]): TSDL_Rect {
  const r = { x: int(v.shift()), y: int(v.shift()), w: int(v.shift()), h: int(v.shift()) }
  return r
}

type ImageFn = (name: string) => TRgbaImage | null

function needImage(image: ImageFn, name: string): TRgbaImage {
  const img = image(name)
  if (img === null) throw new Error(`theme: missing image ${name}`)
  return img
}

// uLandObjects.pas:893 key "object" = name, maxcnt, [inrectcnt,] inland rects…, outrectcnt, outland rects…
function readObject(v: string[], image: ImageFn): TThemeObject {
  const Name = v.shift() ?? ""
  const Surf = needImage(image, Name)
  const Maxcnt = int(v.shift())
  if (Maxcnt < 1 || Maxcnt > MAXTHEMEOBJECTS) {
    throw new Error(`Broken theme. Object's max. count should be between 1 and ${MAXTHEMEOBJECTS}`)
  }
  // Pascal counts commas of the rest: even = old format with exactly one inland rect
  const inrectcnt = (v.length - 1) % 2 === 0 ? 1 : int(v.shift())
  if (inrectcnt > MAXOBJECTRECTS) throw new Error("Broken theme. Too many inland rectangles")
  const inland = Array.from({ length: inrectcnt }, () => ReadRect(v))
  const outrectcnt = int(v.shift())
  if (outrectcnt > MAXOBJECTRECTS) throw new Error("Broken theme. Too many outland rectangles")
  const outland = Array.from({ length: outrectcnt }, () => ReadRect(v))
  return {
    Name,
    Surf,
    Mask: image(`${Name}_mask`),
    inland,
    outland,
    anchors: [],
    overlays: [],
    Width: Surf.width,
    Height: Surf.height,
    Maxcnt,
  }
}

// uLandObjects.pas:955/975 "anchors"/"overlays" = name, count, items… (first object with that name)
function readObjectExtra(v: string[], key: "anchors" | "overlays", image: ImageFn): void {
  const name = v.shift()
  const obj = themeState.ThemeObjects.find((o) => o.Name === name)
  if (!obj) return
  if (obj[key].length !== 0)
    throw new Error(`Broken theme. Duplicate ${key} declaration for ${name}`)
  const cnt = int(v.shift())
  if (cnt > MAXOBJECTRECTS) throw new Error(`Broken theme. Too many ${key} for ${name}`)
  for (let t = 0; t < cnt; t++) {
    if (key === "anchors") obj.anchors.push(ReadRect(v))
    else {
      const x = int(v.shift())
      const y = int(v.shift())
      const Surf = needImage(image, v.shift() ?? "")
      obj.overlays.push({ Position: { x, y }, Surf, Width: Surf.width, Height: Surf.height })
    }
  }
}

function setWater(arr: TSDL_Color[], first: 0 | 1, c: TSDL_Color): void {
  for (let i = first; i < 8; i += 2) arr[i] = { ...c }
}

function setFlakes(v: string[], sd: boolean): void {
  const s = themeState
  const count = int(v[0])
  if (sd) s.vobSDCount = count
  else s.vobCount = count
  if (count <= 0) return
  const [frames, ticks, velocity, fall] = [int(v[1]), int(v[2]), int(v[3]), int(v[4])]
  if (sd)
    Object.assign(s, {
      vobSDFramesCount: frames,
      vobSDFrameTicks: ticks,
      vobSDVelocity: velocity,
      vobSDFallSpeed: fall,
    })
  else
    Object.assign(s, {
      vobFramesCount: frames,
      vobFrameTicks: ticks,
      vobVelocity: velocity,
      vobFallSpeed: fall,
    })
}

// one theme.cfg line (uLandObjects.pas:764-1190); returns false for unknown keys
function readColorKey(key: string, v: string[]): boolean {
  const s = themeState
  switch (key) {
    case "sky":
      s.SkyColor = color(v)
      return true
    case "sd-tint":
      s.SDTint = { ...color(v), a: int(v[3]) }
      return true
    case "border": {
      setExplosionBorderColor(color(v))
      return true
    }
    case "water-top":
      setWater(s.WaterColorArray, 1, color(v))
      return true
    case "water-bottom":
      setWater(s.WaterColorArray, 0, color(v))
      return true
    case "sd-water-top":
      setWater(s.SDWaterColorArray, 1, color(v))
      return true
    case "sd-water-bottom":
      setWater(s.SDWaterColorArray, 0, color(v))
      return true
    case "water-opacity":
      s.WaterOpacity = int(v[0])
      s.SDWaterOpacity = s.WaterOpacity
      return true
    case "sd-water-opacity":
      s.SDWaterOpacity = int(v[0])
      return true
    default:
      return false
  }
}

function readMiscKey(key: string, v: string[], raw: string): void {
  const s = themeState
  switch (key) {
    case "music":
      s.MusicFN = raw
      break
    case "sd-music":
      s.SDMusicFN = raw
      break
    case "fallback-music":
      s.FallbackMusicFN = raw
      break
    case "fallback-sd-music":
      s.FallbackSDMusicFN = raw
      break
    case "clouds":
      s.cCloudsNumber = int(v[0]) & 0xff_ff
      s.cSDCloudsNumber = s.cCloudsNumber
      break
    case "sd-clouds":
      s.cSDCloudsNumber = int(v[0]) & 0xff_ff
      break
    case "water-animation":
      ;[s.watFrames, s.watFrameTicks, s.watMove] = [int(v[0]), int(v[1]), int(v[2])]
      break
    case "sd-water-animation":
      ;[s.watSDFrames, s.watSDFrameTicks, s.watSDMove] = [int(v[0]), int(v[1]), int(v[2])]
      break
    case "flakes":
    case "sd-flakes":
      setFlakes(v, key === "sd-flakes")
      break
    default:
      readFlagKey(key, v)
  }
}

function readFlagKey(key: string, v: string[]): void {
  const s = themeState
  if (key === "flatten-flakes") s.cFlattenFlakes = true
  else if (key === "flatten-clouds") s.cFlattenClouds = true
  else if (key === "ice") s.cIce = true
  else if (key === "snow") s.cSnow = true
  else if (key === "rope-step") s.cRopeNodeStep = Math.max(1, int(v[0]))
  else if (key === "rope-layers") s.cRopeLayers = Math.max(1, Math.min(MAXROPELAYERS, int(v[0])))
  // rq-sky only applies with rqNoBackground (not supported)
}

interface TCfgEntry {
  key: string
  rest: string
  v: string[]
}

// theme.cfg lines "key = a, b, …" (comments start with ';')
function cfgEntries(cfg: string): TCfgEntry[] {
  const out: TCfgEntry[] = []
  for (const raw of cfg.split("\n")) {
    const eq = raw.indexOf("=")
    if (raw.length === 0 || raw.startsWith(";") || eq < 0) continue
    const rest = raw.slice(eq + 1).trim()
    out.push({ key: raw.slice(0, eq).trim(), rest, v: rest.split(",").map((x) => x.trim()) })
  }
  return out
}

// uLandObjects.pas:717 ReadThemeInfo, one key
function readKey({ key, rest, v }: TCfgEntry, image: ImageFn): void {
  if (key === "object") {
    if (themeState.ThemeObjects.length >= MAXTHEMEOBJECTS)
      throw new Error("theme: too many objects")
    themeState.ThemeObjects.push(readObject(v, image))
  } else if (key === "anchors" || key === "overlays") {
    readObjectExtra(v, key, image)
  } else if (key === "spray") {
    const Surf = needImage(image, v[0] ?? "")
    themeState.SprayObjects.push({
      Surf,
      Width: Surf.width,
      Height: Surf.height,
      Maxcnt: int(v[1]),
    })
  } else if (!readColorKey(key, v)) {
    readMiscKey(key, v, rest)
  }
}

// uLandObjects.pas:717 ReadThemeInfo; uLandObjects.pas:1248 LoadThemeConfig
export function LoadThemeConfig(theme: TThemeData): void {
  Object.assign(themeState, defaults())
  setExplosionBorderColor(null)
  const image: ImageFn = (name) => theme.images?.get(name) ?? null
  for (const e of cfgEntries(theme.cfg ?? "")) readKey(e, image)
}

// image names one theme.cfg entry refers to
function entryImages({ key, v }: TCfgEntry, required: string[], optional: string[]): void {
  const name = v[0]
  if (!name) return
  if (key === "object") {
    required.push(name)
    optional.push(`${name}_mask`)
  } else if (key === "spray") {
    required.push(name)
  } else if (key === "overlays") {
    const cnt = int(v[1])
    if (cnt > MAXOBJECTRECTS || v.length < 2 + cnt * 3)
      throw new Error(`Broken theme. Bad overlays declaration for ${name}`)
    for (let t = 0; t < cnt; t++) {
      const o = v[4 + t * 3]
      if (o) required.push(o)
    }
  }
}

// image names theme.cfg refers to (for the loader); "<name>_mask" files are optional
export function themeImageNames(cfg: string): { required: string[]; optional: string[] } {
  const required: string[] = []
  const optional: string[] = []
  for (const e of cfgEntries(cfg)) entryImages(e, required, optional)
  return { required, optional }
}

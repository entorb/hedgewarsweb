// Port of uWorld.DrawWorldStereo sky/horizont/water/waves and uRender.DrawWater/DrawWaves/DrawRepeated.
// Pascal draws in screen space (x centered: WorldDx = -midX; y: WorldDy = H/2 - midY); every layer here is a
// world-space object repositioned each frame (update) to cover the camera view.
// shortcut: weSea water walls, multi-frame water sprites and wrap replication
// are not ported; upgrade with the sudden death / world edge phases.
import type { GameObjects, Scene } from "phaser"
import { landState } from "../../engine/land/land.ts"
import { themeState } from "../../engine/land/theme.ts"
import { TSprite } from "../../engine/types.ts"
import { vars } from "../../engine/variables.ts"
import type { LandBuild } from "../assets/landLoader.ts"
import { queueSprite, spriteKey } from "../assets/spriteStore.ts"

const key = (theme: string, name: string): string => `theme-${theme}-${name}`
const cWaveHeight = 32 // uVariables.pas
const SPRITE_SCALE = 2 // uStore.pas: Sky/horizont textures use Texture^.Scale = 2

export function preloadBackdrop(scene: Scene, land: LandBuild): void {
  const { theme } = land
  for (const name of ["Sky", "horizont", ...land.sideImages]) {
    const k = key(theme, name)
    if (!scene.textures.exists(k)) scene.load.image(k, `data/Themes/${theme}/${name}.png`)
  }
  queueSprite(scene, TSprite.sprWater, theme)
  queueSprite(scene, TSprite.sprSDWater, theme)
}

interface View {
  midX: number
  midY: number
  left: number
  top: number
  right: number
  bottom: number
  width: number
  offsetY: number // uWorld offsetY (<= 0)
}

const div = (a: number, b: number): number => Math.trunc(a / b) // Pascal div

// uWorld.pas:1172 SkyOffset: vertical shift of sky, flakes and clouds
export const skyOffsetOf = (scene: Scene): number => div(viewOf(scene).offsetY, 35) + cWaveHeight

const rgb = (c: { r: number; g: number; b: number } | undefined): number =>
  c ? (c.r << 16) | (c.g << 8) | c.b : 0

export function viewOf(scene: Scene): View {
  const cam = scene.cameras.main
  const width = cam.width / cam.zoom
  const height = cam.height / cam.zoom
  const midX = cam.scrollX + cam.width / 2
  const midY = cam.scrollY + cam.height / 2
  const top = midY - height / 2
  // ScreenBottom = WorldDy - H/(2 zoom) - H/2 + cWaterLine = cWaterLine - view bottom
  const screenBottom = landState.cWaterLine - (top + height)
  return {
    midX,
    midY,
    left: midX - width / 2,
    top,
    right: midX + width / 2,
    bottom: top + height,
    width,
    offsetY: 10 * Math.min(0, -145 - screenBottom),
  }
}

// DrawRepeated: one theme image row (center, optional left/right images) with its bottom edge at offsetY
class Parallax {
  private readonly center: GameObjects.TileSprite
  private readonly left?: GameObjects.TileSprite
  private readonly right?: GameObjects.TileSprite

  private readonly land: LandBuild
  private readonly divisor: number

  constructor(
    scene: Scene,
    land: LandBuild,
    // divisor: Shift = (WorldDx + LAND_WIDTH div 2) * 3 div divisor
    names: { main: string; left: string; right: string; divisor: number; depth: number },
  ) {
    const { depth } = names
    this.land = land
    this.divisor = names.divisor
    const make = (name: string): GameObjects.TileSprite | undefined => {
      const k = key(land.theme, name)
      if (!scene.textures.exists(k)) return undefined
      const { width, height } = scene.textures.get(k).getSourceImage()
      return scene.add
        .tileSprite(0, 0, width, height, k)
        .setOrigin(0, 0)
        .setScale(SPRITE_SCALE)
        .setDepth(depth)
    }
    const center = make(names.main)
    if (!center) throw new Error(`backdrop: missing ${names.main}`)
    this.center = center
    this.left = make(names.left)
    this.right = make(names.right) ?? make(names.left)
  }

  setTint(color: number, alpha: number): void {
    for (const s of [this.center, this.left, this.right]) s?.setTint(color).setAlpha(alpha)
  }

  update(v: View, offsetY: number): void {
    const { center, left, right } = this
    const shift = div((-v.midX + this.land.width / 2) * 3, this.divisor)
    const w = center.frame.width * SPRITE_SCALE
    const bottom = this.land.height + offsetY
    if (!left) {
      // repeat to both sides, tile boundaries at Shift mod w (screen) -> world
      const h = center.frame.height * SPRITE_SCALE
      center.setPosition(v.left, bottom - h)
      center.setSize(Math.ceil(v.width / SPRITE_SCALE) + 1, center.frame.height)
      center.tilePositionX = (v.left - (shift + v.midX)) / SPRITE_SCALE
      return
    }
    center.setSize(center.frame.width, center.frame.height)
    center.tilePositionX = 0
    const cx = shift - w / 2 + v.midX
    center.setPosition(cx, bottom - center.frame.height * SPRITE_SCALE)
    this.side(left, { x: v.left, to: cx, bottom, tileX: (v.left - cx) / SPRITE_SCALE })
    if (right) {
      this.side(right, { x: cx + w, to: v.right, bottom, tileX: 0 })
    }
  }

  private side(
    s: GameObjects.TileSprite,
    p: { x: number; to: number; bottom: number; tileX: number },
  ): void {
    const width = (p.to - p.x) / SPRITE_SCALE
    s.setVisible(width > 0)
    if (width <= 0) return
    s.setPosition(p.x, p.bottom - s.frame.height * SPRITE_SCALE)
    s.setSize(Math.ceil(width), s.frame.height)
    s.tilePositionX = p.tileX
  }
}

interface WaveSpec {
  dir: number
  dx: (worldDx: number) => number
  dy: (offsetY: number) => number
  tnt: number
  depth: number
}

interface BodySpec {
  full: boolean // alpha 255 (else theme water opacity)
  oy: (offsetY: number) => number
  depth: number
}

const FAR_DEPTH = -9
const NEAR_DEPTH = 9
// uWorld.pas:1195-1275, in draw order
const BODIES: BodySpec[] = [
  { full: true, oy: (o) => div(o, 35) + cWaveHeight, depth: FAR_DEPTH },
  { full: true, oy: () => 0, depth: 0.5 },
  { full: false, oy: () => 0, depth: NEAR_DEPTH },
  { full: false, oy: (o) => -div(o, 20), depth: NEAR_DEPTH + 0.3 },
  { full: false, oy: (o) => -div(o, 10), depth: NEAR_DEPTH + 0.5 },
]
const WAVES: WaveSpec[] = [
  { dir: 1, dx: (d) => -div(d, 32), dy: (o) => div(o, 35), tnt: 64, depth: FAR_DEPTH + 0.1 },
  { dir: -1, dx: (d) => 25 + div(d, 25), dy: (o) => div(o, 38), tnt: 48, depth: FAR_DEPTH + 0.2 },
  { dir: 1, dx: (d) => 75 - div(d, 19), dy: (o) => div(o, 45), tnt: 32, depth: FAR_DEPTH + 0.3 },
  { dir: -1, dx: (d) => 100 + div(d, 14), dy: (o) => div(o, 70), tnt: 24, depth: FAR_DEPTH + 0.4 },
  { dir: 1, dx: (d) => 25 - div(d, 9), dy: () => 0, tnt: 12, depth: NEAR_DEPTH + 0.1 },
  { dir: -1, dx: (d) => 50 + div(d, 6), dy: (o) => -div(o, 40), tnt: 8, depth: NEAR_DEPTH + 0.2 },
  { dir: 1, dx: (d) => 75 - div(d, 4), dy: (o) => -div(o, 20), tnt: 2, depth: NEAR_DEPTH + 0.4 },
  { dir: -1, dx: (d) => 25 + div(d, 3), dy: (o) => -div(o, 10), tnt: 0, depth: NEAR_DEPTH + 0.6 },
]

export class Backdrop {
  private readonly parallax: Parallax[]
  private readonly bodies: GameObjects.Graphics[]
  private readonly waves: GameObjects.TileSprite[]
  private readonly edge?: GameObjects.Graphics
  private sdSky = false

  private readonly scene: Scene
  private readonly land: LandBuild

  constructor(scene: Scene, land: LandBuild) {
    this.scene = scene
    this.land = land
    scene.cameras.main.setBackgroundColor(land.sky)
    this.parallax = [
      new Parallax(scene, land, {
        main: "Sky",
        left: "SkyL",
        right: "SkyR",
        divisor: 8,
        depth: -20,
      }),
      new Parallax(scene, land, {
        main: "horizont",
        left: "horizontL",
        right: "horizontR",
        divisor: 5,
        depth: -19,
      }),
    ]
    this.bodies = BODIES.map((b) => scene.add.graphics().setDepth(b.depth))
    const wk = spriteKey(TSprite.sprWater)
    const src = scene.textures.get(wk).getSourceImage()
    this.waves = WAVES.map((w) =>
      scene.add.tileSprite(0, 0, src.width, src.height, wk).setOrigin(0, 0).setDepth(w.depth),
    )
    if (land.worldEdge) {
      this.edge = scene.add.graphics().setDepth(4)
      this.edge.lineStyle(4, 0xff_ff_ff, 0.5)
      this.edge.lineBetween(land.leftX, 0, land.leftX, land.waterLine)
      this.edge.lineBetween(land.rightX, 0, land.rightX, land.waterLine)
    }
  }

  // view-anchored layers: a wrap replica camera must not draw them shifted
  objects(): GameObjects.GameObject[] {
    return [...this.bodies, ...this.waves, ...(this.edge ? [this.edge] : [])]
  }

  // now: real time in ms (RealTicks)
  update(now: number): void {
    const v = viewOf(this.scene)
    const skyOffset = div(v.offsetY, 35) + cWaveHeight
    const screenBottom = landState.cWaterLine - v.bottom
    let horizontOffset = skyOffset
    if (screenBottom > skyOffset) horizontOffset += div(screenBottom - skyOffset, 20)
    this.applySky()
    this.parallax[0]?.update(v, skyOffset)
    this.parallax[1]?.update(v, horizontOffset)
    BODIES.forEach((b, i) => {
      this.drawBody(this.bodies[i], v, b)
    })
    WAVES.forEach((w, i) => {
      this.drawWave(this.waves[i], v, w, now)
    })
    if (this.edge) this.edge.y = landState.cWaterLine - this.land.waterLine
  }

  // uGears.pas:1258 sky color * SDTint, uWorld.pas:1179 sky tint
  private applySky(): void {
    const sd = vars.SuddenDeathDmg
    if (sd === this.sdSky) return
    this.sdSky = sd
    const { SkyColor: c, SDTint: t } = themeState
    const k = (a: number, b: number): number => Math.round((a * b) / 255)
    this.scene.cameras.main.setBackgroundColor(
      sd ? rgb({ r: k(c.r, t.r), g: k(c.g, t.g), b: k(c.b, t.b) }) : this.land.sky,
    )
    this.parallax[0]?.setTint(sd ? rgb(t) : 0xff_ff_ff, sd ? t.a / 255 : 1)
  }

  private drawBody(g: GameObjects.Graphics | undefined, v: View, b: BodySpec): void {
    if (!g) return
    const top = Math.max(landState.cWaterLine + b.oy(v.offsetY), v.top)
    g.clear()
    if (top >= v.bottom) return
    const sd = vars.SuddenDeathDmg
    const bottomColor = sd ? rgb(themeState.SDWaterColorArray[0]) : this.land.waterBottom
    const topColor = sd ? rgb(themeState.SDWaterColorArray[1]) : this.land.waterTop
    const opacity = sd ? themeState.SDWaterOpacity / 255 : this.land.waterOpacity
    const alpha = b.full ? 1 : opacity
    g.fillGradientStyle(topColor, topColor, bottomColor, bottomColor, alpha)
    g.fillRect(v.left, top, v.width, v.bottom - top)
  }

  private drawWave(s: GameObjects.TileSprite | undefined, v: View, w: WaveSpec, now: number): void {
    if (!s) return
    const sd = vars.SuddenDeathDmg
    const wk = spriteKey(sd ? TSprite.sprSDWater : TSprite.sprWater)
    if (s.texture.key !== wk) s.setTexture(wk)
    const { width: spriteWidth, height: spriteHeight } = s.frame
    const worldDx = -v.midX
    const top = landState.cWaterLine - cWaveHeight + w.dy(v.offsetY)
    const visible = top < v.bottom && top + spriteHeight > v.top
    s.setVisible(visible)
    if (!visible) return
    const move =
      (div(div(now * (sd ? themeState.watSDMove : themeState.watMove), 100), 64) * w.dir +
        w.dx(worldDx) +
        v.midX) %
      spriteWidth
    s.setPosition(v.left, top)
    s.setSize(Math.ceil(v.width), spriteHeight)
    // texture u = -nWaves/2 + move/(w-1) at the left view edge (DrawWaves TextureBuffer[3])
    s.tilePositionX = -v.width / 2 + (move * spriteWidth) / (spriteWidth - 1)
    const c = (sd ? themeState.SDWaterColorArray : themeState.WaterColorArray)[1] ?? {
      r: 255,
      g: 255,
      b: 255,
    }
    const t = (x: number): number => div(w.tnt * x, 255) + 255 - w.tnt
    s.setTint((t(c.r) << 16) | (t(c.g) << 8) | t(c.b))
  }
}

// Gear sprites (subset of uGearsRender.pas): hedgehogs with name/health tags, crosshair,
// mines, barrels, graves, flames. Reads engine state each frame, never writes it.

import type { GameObjects, Scene } from "phaser"
import { i18n } from "../../data/i18n.ts"
import { teamColor } from "../../data/teamColor.ts"
import { GetCurAmmoEntry } from "../../engine/ammos.ts"
import {
  cMaxAngle,
  cPowerDivisor,
  gmLeft,
  gmRight,
  gstAnimation,
  gstAttacking,
  gstChooseTarget,
  gstDrowning,
  gstFrozen,
  gstHHDriven,
  gstMoving,
  gsttmpFlag,
  htTransparent,
  NoPointX,
  posCaseAmmo,
  posCaseHealth,
  posCaseUtility,
} from "../../engine/consts.ts"
import { visualRandom } from "../../engine/events.ts"
import { hwFloat2Float, hwRound, hwSign, isZero } from "../../engine/fixed.ts"
import type { TGear } from "../../engine/gears/gear.ts"
import { RopePoints } from "../../engine/gears/handlers/rope.ts"
import { landState } from "../../engine/land/land.ts"
import { TAmmoType, TGearType, TSprite, TVisualGearType, TWorldEdge } from "../../engine/types.ts"
import { vars } from "../../engine/variables.ts"
import { AddVisualGear } from "../../engine/visual/visualGears.ts"
import { frameIndex, queueSprite, spriteKey } from "../assets/spriteStore.ts"
import { SpritesData } from "../assets/sprites.ts"
import { ShotMemory } from "../shotMemory.ts"
import { tagLines, viewState } from "../viewState.ts"
import { FingerView, preloadFinger } from "./fingerView.ts"
import {
  CONTOUR_DEPTH,
  createFlyerExtras,
  createFuelText,
  drawFlyer,
  flyerSprites,
  needsContour,
} from "./flyerView.ts"
import { createHogLayers, drawHogLayers, type HogLayers, preloadHogSprites } from "./hogView.ts"
import { LaserSight } from "./laserSight.ts"
import { RopeNodes } from "./ropeNodes.ts"
import { preloadSwitcher, SwitcherView } from "./switcherView.ts"
import { preloadTargetMark, TargetMark } from "./targetMark.ts"

const G = "data/Graphics"

// key, file, frame size (uVariables.pas SpritesData)
const sheets: [string, string, number][] = [
  ["hhwalk", `${G}/Hedgehog.png`, 32],
  ["hhidle", `${G}/Hedgehog/Idle.png`, 32],
  ["barrel", `${G}/Explosives.png`, 48],
  ["grave", `${G}/Graves/Statue.png`, 32],
  ["crosshair", `${G}/Crosshair.png`, 32],
  ["drill", `${G}/Drill.png`, 64],
  ["airdrill", `${G}/AirDrill.png`, 64],
]

// gear kinds drawn rotated along their flight path from the generated sprite table
// (uGearsRender.pas DrawGear: DrawSpriteRotated(spr, x, y, 0, DxDy2Angle(dY, dX)))
const flightSprites: Partial<Record<TGearType, TSprite>> = {
  [TGearType.gtShell]: TSprite.sprBazookaShell,
  [TGearType.gtMortar]: TSprite.sprMortar,
  [TGearType.gtAirBomb]: TSprite.sprAirBomb,
  [TGearType.gtNapalmBomb]: TSprite.sprNapalmBomb,
}

// turn with DirAngle (CalcRotationDirAngle); cluster fragments keep 0
const spinSprites: Partial<Record<TGearType, TSprite>> = {
  [TGearType.gtGrenade]: TSprite.sprBomb,
  [TGearType.gtClusterBomb]: TSprite.sprClusterBomb,
  [TGearType.gtCluster]: TSprite.sprClusterParticle,
  [TGearType.gtMine]: TSprite.sprMineOff,
  [TGearType.gtSMine]: TSprite.sprSMineOff,
  [TGearType.gtWatermelon]: TSprite.sprWatermelon,
  [TGearType.gtHellishBomb]: TSprite.sprHellishBomb,
  [TGearType.gtGasBomb]: TSprite.sprCheese,
  [TGearType.gtSnowball]: TSprite.sprSnowball,
  [TGearType.gtKnife]: TSprite.sprKnife,
}

// uGearsRender.pas:1453 crate sprite per content flag, idle frame from t = RealTicks shr 6
const caseSprites: [pos: number, spr: TSprite, frame: (t: number) => number][] = [
  [posCaseAmmo, TSprite.sprCase, (t) => (t % 64 > 18 ? 0 : t % 64)],
  [posCaseHealth, TSprite.sprFAid, (t) => ((t + 38) % 64 > 13 ? 0 : (t + 38) % 64)],
  [posCaseUtility, TSprite.sprUtility, (t) => (t % 70 > 23 ? 0 : t % 70) % 12],
]

const mineKinds = new Set<number>([TGearType.gtMine, TGearType.gtSMine, TGearType.gtAirMine])

const graveKey = (name: string): string => `grave:${name}`

export function preloadGearSprites(scene: Scene, theme: string): void {
  for (const [key, url, size] of sheets)
    scene.load.spritesheet(key, url, { frameWidth: size, frameHeight: size })
  // uStore.LoadGraves: per-team grave, a missing file falls back to Statue (key "grave")
  for (const name of new Set(vars.TeamsArray.map((t) => t.GraveName)))
    if (name !== "Statue" && name !== "")
      scene.load.spritesheet(graveKey(name), `${G}/Graves/${name}.png`, {
        frameWidth: 32,
        frameHeight: 32,
      })
  const extra = [
    TSprite.sprPower,
    TSprite.sprFlame,
    TSprite.sprExplosivesRoll,
    TSprite.sprDynamite,
    TSprite.sprParachute,
    TSprite.sprRopeHook,
    TSprite.sprMineOn,
    TSprite.sprSMineOn,
    TSprite.sprAirMine,
    TSprite.sprFrozenAirMine,
    TSprite.sprPiano,
    TSprite.sprBee,
    TSprite.sprSnowDust,
    TSprite.sprMineDead,
    TSprite.sprAirplane,
    TSprite.sprMolotov,
    TSprite.sprBalls,
    TSprite.sprPHammer,
    TSprite.sprCakeWalk,
    TSprite.sprCakeDown,
    TSprite.sprTardis,
    TSprite.sprPortal,
    TSprite.sprIceGun,
    ...caseSprites.map(([, spr]) => spr),
  ]
  const all = [
    ...Object.values(flightSprites),
    ...Object.values(spinSprites),
    ...Object.values(flyerSprites),
    ...extra,
  ]
  for (const spr of all) queueSprite(scene, spr, "")
  for (const spr of [TSprite.sprAmGirder, TSprite.sprAmRubber, TSprite.sprRopeNode])
    queueSprite(scene, spr, theme)
  preloadHogSprites(scene)
  preloadFinger(scene)
  preloadTargetMark(scene)
  preloadSwitcher(scene)
}

// uUtils.pas DxDy2Angle (degrees)
const dxDy2Angle = (g: TGear): number =>
  (Math.atan2(hwFloat2Float(g.dY), hwFloat2Float(g.dX)) * 180) / Math.PI

// sheets Pascal draws with DrawSpriteRotatedF: frame 0, not the whole texture
const framedFlight = new Set<TSprite>([TSprite.sprWatermelon, TSprite.sprKnife])

// DrawTextureRotated stretches the whole texture over 2·Width × 2·Height
function addFlightSprite(scene: Scene, spr: TSprite): GameObjects.Sprite {
  if (framedFlight.has(spr))
    return scene.add.sprite(0, 0, spriteKey(spr), frameIndex(scene, spr, 0)).setDepth(5)
  const d = SpritesData[spr] as (typeof SpritesData)[number]
  return scene.add
    .sprite(0, 0, spriteKey(spr), "__BASE")
    .setDisplaySize(d.w * 2, d.h * 2)
    .setDepth(5)
}

type Drawer = (g: TGear, s: Shown, x: number, y: number) => void

const flyerKeys = (): Record<number, string> =>
  Object.fromEntries(Object.entries(flyerSprites).map(([k, spr]) => [k, spriteKey(spr)]))

const flyerDrawers = (scene: () => Scene): Record<number, Drawer> =>
  Object.fromEntries(
    Object.keys(flyerSprites).map((k) => [k, (g, s, x, y) => drawFlyer(scene(), g, s, x, y)]),
  )

const POWER_SEGMENTS = 25 // (cMaxPower * 24) div cPowerDivisor + 1

const caseSprite = (g: TGear) =>
  caseSprites.find(([pos]) => (g.Pos & pos) !== 0) ?? (caseSprites[0] as (typeof caseSprites)[0])

// Pascal sprite frames run down the first column, Phaser numbers row-major
const colMajor = (frame: number, rows: number, cols: number): number =>
  (frame % rows) * cols + Math.trunc(frame / rows)

interface Shown {
  sprite: GameObjects.Sprite
  tag?: GameObjects.Text
  info?: GameObjects.Text // timer digits / health number (RenderGearTimer, RenderGearHealth)
  layers?: HogLayers
  extras?: GameObjects.Sprite[] // overlay sprites (airplane frames)
  gfx?: GameObjects.Graphics // ice beam
}

const css = (rgb: number): string => `#${(rgb & 0xff_ff_ff).toString(16).padStart(6, "0")}`

// uGearsRender.pas:1692 time box: clan-tinted frame 0 + white frame 1, pulsing with Power (solid while Pos 2)
function drawTardis(g: TGear, s: Shown, x: number, y: number): void {
  const pulse = 1 - Math.abs(0.5 - (vars.GameTicks % 2000) / 2000)
  const alpha = g.Pos === 2 ? 1 : Math.max(0, Math.round(g.Power * pulse)) / 255
  const visible = g.Pos !== 4
  s.sprite
    .setFrame(frameIndex(s.sprite.scene, TSprite.sprTardis, 0))
    .setPosition(x, y - 24)
    .setTint(teamColor(g.Hedgehog?.Team))
    .setAlpha(alpha)
    .setVisible(visible)
  s.extras?.[0]
    ?.setPosition(x, y - 24)
    .setAlpha(alpha)
    .setVisible(visible)
}

// uGearsRender.pas:1707 ice beam from the hog to its target (or the beam tip), fuel text above the hog;
// the gun in the hog's hand is a hog-render leftover
function drawIceGun(g: TGear, s: Shown): void {
  s.sprite.setVisible(false)
  s.gfx?.clear()
  const hg = g.Hedgehog?.Gear
  if (!hg) return
  const hx = hwRound(hg.X)
  const hy = hwRound(hg.Y)
  const aimed = g.Target.X !== NoPointX
  const i = 100 + Math.floor(Math.random() * 100) // NOSONAR render-only flicker
  s.gfx
    ?.lineStyle(4, (i << 16) | (i << 8) | 0xff, 0x40 / 255)
    .lineBetween(hx, hy, aimed ? g.Target.X : hwRound(g.X), aimed ? g.Target.Y : hwRound(g.Y))
  s.tag?.setText(i18n("Fuel: %1", g.Damage)).setPosition(hx, hy - 40)
}

// uGearsRender.pas:346 land gun: only "Fuel: n" above the hog (sprite stays hidden)
function drawLandGun(g: TGear, s: Shown): void {
  s.sprite.setVisible(false)
  const hg = g.Hedgehog?.Gear
  if (hg) s.tag?.setText(i18n("Fuel: %1", g.Damage)).setPosition(hwRound(hg.X), hwRound(hg.Y) - 40)
}

function airMineFrame(g: TGear, t: number): number {
  if ((g.State & gstFrozen) !== 0) return 0
  if (g.Tag !== 0) return 16 + (Math.trunc(t / 50 + g.uid) % 16)
  if ((g.State & gsttmpFlag) === 0) return 15
  if (g.Hedgehog?.Gear != null) return Math.trunc(t / 25 + g.uid) % 16
  return (g.State & gstChooseTarget) === 0 ? 15 : 3
}

// Phaser.TintModes.FILL
const TINT_FILL = 1

export class GearView {
  private readonly shown = new Map<TGear, Shown>()
  private readonly crosshair: GameObjects.Sprite
  private readonly crosshairOutline: GameObjects.Sprite
  private readonly laser: LaserSight
  private readonly finger: FingerView
  private readonly targetMark: TargetMark
  private readonly switcher: SwitcherView
  private readonly placing: GameObjects.Sprite
  private readonly power: GameObjects.Sprite[]
  private readonly shots = new ShotMemory()
  private readonly lastShot: GameObjects.Arc
  private readonly rope: GameObjects.Graphics
  private readonly hook: GameObjects.Sprite
  private readonly nodes: RopeNodes

  private readonly scene: Scene

  constructor(scene: Scene) {
    this.scene = scene
    this.crosshairOutline = scene.add
      .sprite(0, 0, "crosshair")
      .setDepth(5.9)
      .setTint(0xff_ff_ff)
      .setTintMode(TINT_FILL)
      .setVisible(false)
    this.crosshair = scene.add.sprite(0, 0, "crosshair").setDepth(6).setVisible(false)
    this.laser = new LaserSight(scene)
    this.finger = new FingerView(scene)
    this.targetMark = new TargetMark(scene)
    this.switcher = new SwitcherView(scene)
    this.placing = scene.add.sprite(0, 0, spriteKey(TSprite.sprAmGirder)).setDepth(6).setAlpha(0.6)
    this.placing.setVisible(false)
    this.rope = scene.add.graphics().setDepth(4)
    this.nodes = new RopeNodes(scene)
    this.hook = addFlightSprite(scene, TSprite.sprRopeHook).setVisible(false)
    this.lastShot = scene.add
      .circle(0, 0, 4)
      .setStrokeStyle(2, 0xff_ff_ff)
      .setDepth(6)
      .setVisible(false)
    this.power = Array.from({ length: POWER_SEGMENTS }, () =>
      scene.add.sprite(0, 0, spriteKey(TSprite.sprPower)).setDepth(6).setVisible(false),
    )
  }

  private create(g: TGear): Shown | null {
    const spr = flightSprites[g.Kind] ?? spinSprites[g.Kind]
    if (spr !== undefined) {
      const s: Shown = { sprite: addFlightSprite(this.scene, spr) }
      this.shown.set(g, s)
      return s
    }
    if (g.Kind === TGearType.gtAirAttack) {
      const s = this.createPlane()
      this.shown.set(g, s)
      return s
    }
    const key = {
      [TGearType.gtHedgehog]: "hhidle",
      [TGearType.gtExplosives]: "barrel",
      [TGearType.gtGrave]: "grave",
      [TGearType.gtFlame]: spriteKey(TSprite.sprFlame),
      [TGearType.gtDynamite]: spriteKey(TSprite.sprDynamite),
      [TGearType.gtParachute]: spriteKey(TSprite.sprParachute),
      [TGearType.gtCase]: spriteKey(caseSprite(g)[1]),
      [TGearType.gtMolotov]: spriteKey(TSprite.sprMolotov),
      [TGearType.gtBall]: spriteKey(TSprite.sprBalls),
      [TGearType.gtPickHammer]: spriteKey(TSprite.sprPHammer),
      [TGearType.gtDrill]: "drill",
      [TGearType.gtAirMine]: spriteKey(TSprite.sprAirMine),
      [TGearType.gtPiano]: spriteKey(TSprite.sprPiano),
      [TGearType.gtBee]: spriteKey(TSprite.sprBee),
      [TGearType.gtFlake]: spriteKey(TSprite.sprSnowDust),
      [TGearType.gtCake]: spriteKey(TSprite.sprCakeWalk),
      [TGearType.gtTardis]: spriteKey(TSprite.sprTardis),
      [TGearType.gtPortal]: spriteKey(TSprite.sprPortal),
      [TGearType.gtIceGun]: spriteKey(TSprite.sprIceGun),
      [TGearType.gtLandGun]: spriteKey(TSprite.sprIceGun),
      ...flyerKeys(),
    }[g.Kind as number]
    if (!key) return null
    const sprite = this.scene.add.sprite(0, 0, this.textureFor(g, key)).setDepth(5)
    const s: Shown = { sprite }
    if (g.Kind === TGearType.gtPiano) s.extras = this.createPianoTrail()
    if (g.Kind === TGearType.gtTardis)
      s.extras = [
        this.scene.add.sprite(0, 0, key, frameIndex(this.scene, TSprite.sprTardis, 1)).setDepth(5),
      ]
    if (g.Kind === TGearType.gtCase)
      s.extras = [
        this.scene.add.sprite(0, 0, spriteKey(TSprite.sprPortal)).setDepth(5).setAngle(270),
      ]
    if (g.Kind === TGearType.gtAirMine)
      s.extras = [
        this.scene.add
          .sprite(
            0,
            0,
            spriteKey(TSprite.sprAirMine),
            frameIndex(this.scene, TSprite.sprAirMine, 32),
          )
          .setDepth(CONTOUR_DEPTH),
      ]
    if (flyerSprites[g.Kind] !== undefined) s.extras = createFlyerExtras(this.scene, g)
    if (g.Kind === TGearType.gtJetpack || g.Kind === TGearType.gtLandGun)
      s.tag = createFuelText(this.scene)
    if (g.Kind === TGearType.gtIceGun) {
      s.tag = createFuelText(this.scene)
      s.gfx = this.scene.add.graphics().setDepth(4)
    }
    const hh = g.Hedgehog
    if (g.Kind === TGearType.gtHedgehog && hh) {
      const color = css(teamColor(hh.Team))
      s.tag = this.scene.add.text(0, 0, "", {
        fontFamily: "sans-serif",
        fontSize: "11px",
        color,
        stroke: "#000",
        strokeThickness: 3,
        align: "center",
      })
      s.tag.setOrigin(0.5, 1).setDepth(7)
      s.layers = createHogLayers(this.scene)
    }
    this.shown.set(g, s)
    return s
  }

  private textureFor(g: TGear, key: string): string {
    const grave = graveKey(g.Hedgehog?.Team.GraveName ?? "")
    return g.Kind === TGearType.gtGrave && this.scene.textures.exists(grave) ? grave : key
  }

  // uGearsRender.pas:1753 timers of non-mine gears always, mines and health numbers with gearinfo
  private infoText(g: TGear): string {
    const timer =
      g.RenderTimer && g.Timer > 0 && (viewState.gearInfo || !mineKinds.has(g.Kind))
        ? `${Math.max(1, Math.trunc(g.Timer / 1000))}`
        : ""
    const health =
      viewState.gearInfo &&
      g.RenderHealth &&
      (g.Kind === TGearType.gtExplosives ||
        (g.Kind === TGearType.gtCase && (g.Pos & posCaseHealth) !== 0))
    return health ? `${g.Health}` : timer
  }

  private drawInfo(g: TGear, s: Shown, x: number, y: number): void {
    const text = this.infoText(g)
    if (text === "") {
      s.info?.setVisible(false)
      return
    }
    s.info ??= createFuelText(this.scene)
    const health = g.Kind === TGearType.gtExplosives || g.Kind === TGearType.gtCase
    s.info
      .setText(text)
      .setVisible(true)
      .setPosition(x + (health ? 0 : 8), y + (health ? -38 : 8))
  }

  // uGearsRender.pas:1542 plane = body (clan tint) + detail + propeller (sea edge: frame 3) overlays
  private createPlane(): Shown {
    const mk = (): GameObjects.Sprite =>
      this.scene.add.sprite(0, 0, spriteKey(TSprite.sprAirplane)).setDepth(5)
    const sprite = mk() // body first: same depth, so the overlays draw above it
    return { sprite, extras: [mk(), mk()] }
  }

  private drawPlane(g: TGear, s: Shown, x: number, y: number): void {
    const spr = TSprite.sprAirplane
    const frames = [0, 1, landState.WorldEdge === TWorldEdge.weSea ? 3 : 2]
    for (const [i, o] of [s.sprite, ...(s.extras ?? [])].entries()) {
      o.setFrame(frameIndex(this.scene, spr, frames[i] ?? 0))
        .setPosition(x, y)
        .setFlipX(g.Tag < 0)
    }
    s.sprite.setTint(g.Tint >>> 8)
  }

  // uGearsRender.pas:1409/1446 mine and sticky mine sprite by state
  private drawMine(g: TGear, s: Shown): void {
    const armed = (g.State & gstAttacking) !== 0 && (g.Timer & 0x3_ff) >= 420
    const sticky = g.Kind === TGearType.gtSMine
    const off = sticky ? TSprite.sprSMineOff : TSprite.sprMineOff
    const on = sticky ? TSprite.sprSMineOn : TSprite.sprMineOn
    const live = armed ? on : off
    const spr = g.Health === 0 ? TSprite.sprMineDead : live
    s.sprite.setTexture(spriteKey(spr), "__BASE").setAngle(g.DirAngle)
  }

  // uGearsRender.pas:1643 eight faint copies trail the falling piano
  private createPianoTrail(): GameObjects.Sprite[] {
    return Array.from({ length: 8 }, () =>
      this.scene.add
        .sprite(0, 0, spriteKey(TSprite.sprPiano))
        .setDepth(4.9)
        .setAlpha(16 / 255),
    )
  }

  private drawPiano(g: TGear, s: Shown, x: number, y: number): void {
    const drowning = (g.State & gstDrowning) !== 0
    for (const [i, o] of (s.extras ?? []).entries())
      o.setVisible(!drowning).setPosition(x, y - Math.round(hwFloat2Float(g.dY) * 4 * (8 - i)))
  }

  // uGearsRender.pas:1415 air mine: frozen, stunned sparks, dark while inactive, signal lamp flashing/on/off
  private drawAirMine(g: TGear, s: Shown): void {
    const frame = airMineFrame(g, this.scene.time.now)
    const spr = (g.State & gstFrozen) === 0 ? TSprite.sprAirMine : TSprite.sprFrozenAirMine
    s.sprite.setTexture(spriteKey(spr), frameIndex(this.scene, spr, frame))
    if ((g.State & gstFrozen) === 0 && g.Tag === 0 && (g.State & gsttmpFlag) === 0)
      s.sprite.setTint(0x96_96_96)
    else s.sprite.clearTint()
    this.drawAirMineContour(g, s)
  }

  // uGearsRender.pas:364 contour under opaque water, tinted by the mine state
  private drawAirMineContour(g: TGear, s: Shown): void {
    const o = s.extras?.[0]
    if (!o) return
    const x = hwRound(g.X)
    o.setPosition(x, hwRound(g.Y)).setVisible(needsContour(x, hwRound(g.Y), g.Radius + 16, 24))
    const dim = (g.State & gstFrozen) !== 0 || (g.State & gsttmpFlag) === 0 || g.Tag !== 0
    const chasing = g.Hedgehog?.Gear != null
    if (dim || (!chasing && (g.State & gstChooseTarget) === 0)) o.setTint(0xff_ff_ff).setAlpha(0.5)
    else if (chasing) o.setTint(0xff_30_30).setAlpha(1)
    else o.clearTint().setAlpha(1)
  }

  // uGearsRender.pas:1514 fuse sparks, spawned by the view as unsynced visual gears
  private dynamiteSparks(g: TGear): void {
    if (visualRandom(3) !== 0 || (g.State & gstDrowning) !== 0) return
    AddVisualGear(
      hwRound(g.X) + 12 - (g.Tag >> 1),
      hwRound(g.Y) - 16,
      TVisualGearType.vgtStraightShot,
      TSprite.sprStar,
    )
  }

  private drawHog(g: TGear, s: Shown, x: number, y: number): void {
    const hh = g.Hedgehog
    if (s.layers) drawHogLayers(this.scene, g, s.sprite, s.layers)
    const lines = tagLines(hh?.Name ?? "", g.Health)
    s.tag
      ?.setText(lines.join("\n"))
      .setAlpha((viewState.tagsMask & htTransparent) === 0 ? 1 : 0.5)
      .setPosition(x, y - 14)
  }

  // uGearsRender.pas:1497 rolling barrels turn along DirAngle, resting ones wobble
  private drawBarrel(g: TGear, s: Shown, x: number, y: number): void {
    if ((g.State & gstAnimation) === 0) {
      // idle wobble: frames 0..18 run through once per 64 ticks of 64 ms, offset by uid
      const i = (Math.trunc(this.scene.time.now / 64) + g.uid * 3) % 64
      s.sprite.setTexture("barrel", colMajor(i > 18 ? 0 : i, 10, 2))
      s.sprite.setAngle(0)
      return
    }
    const frame = (g.State & gsttmpFlag) === 0 ? 0 : 1
    const spr = TSprite.sprExplosivesRoll
    s.sprite.setTexture(spriteKey(spr), frameIndex(this.scene, spr, frame))
    s.sprite.setPosition(x, y + 4).setAngle(g.DirAngle)
  }

  // uGearsRender.pas:1537 DrawTextureF(sprFlame, 2 / (Tag mod 3 + 2), (RealTicks shr 7 + Tag) mod 8)
  private drawFlame(g: TGear, s: Shown): void {
    const frame = (Math.trunc(this.scene.time.now / 128) + g.Tag) % 8
    s.sprite
      .setFrame(frameIndex(this.scene, TSprite.sprFlame, frame))
      .setScale(2 / ((g.Tag % 3) + 2))
      .setFlipX((g.Tag & 1) !== 0)
  }

  // uGearsRender.pas:1453 DrawSprite(spr, x - 24, y - 24, i), frozen crates show frame 0
  // uGearsRender.pas:1491 spawn: a portal at the origin height (Angle) opens and closes while the crate drops in
  private drawCase(g: TGear, s: Shown, x: number): void {
    const [, spr, frame] = caseSprite(g)
    const i = (g.State & gstFrozen) === 0 ? frame(Math.trunc(this.scene.time.now / 64)) : 0
    s.sprite.setVisible(g.Timer > 1000).setFrame(frameIndex(this.scene, spr, i))
    const portal = s.extras?.[0]
    const scale = Math.min(Math.abs(1.25 - (g.Timer % 1333) / 400), 1.25)
    portal
      ?.setVisible(g.Timer < 1833)
      .setScale(scale)
      .setFrame(frameIndex(this.scene, TSprite.sprPortal, 4 + g.Tag))
      .setPosition(x, g.Angle - 16)
  }

  // per-kind drawing after the sprite got its position; flight/spin sprites only turn
  private readonly drawers: Partial<
    Record<TGearType, (g: TGear, s: Shown, x: number, y: number) => void>
  > = {
    [TGearType.gtHedgehog]: (g, s, x, y) => this.drawHog(g, s, x, y),
    [TGearType.gtMine]: (g, s) => this.drawMine(g, s),
    [TGearType.gtSMine]: (g, s) => this.drawMine(g, s),
    [TGearType.gtAirMine]: (g, s) => this.drawAirMine(g, s),
    [TGearType.gtPiano]: (g, s, x, y) => this.drawPiano(g, s, x, y),
    // uGearsRender.pas:1670 land gun flake: tinted 8x8 dust (shortcut: whole 22 px frame scaled down)
    [TGearType.gtFlake]: (g, s) =>
      s.sprite
        .setVisible((g.State & gsttmpFlag) !== 0)
        .setDisplaySize(8, 8)
        .setTint(g.Tint >>> 8)
        .setAngle(g.DirAngle),
    [TGearType.gtExplosives]: (g, s, x, y) => this.drawBarrel(g, s, x, y),
    [TGearType.gtFlame]: (g, s) => this.drawFlame(g, s),
    [TGearType.gtCase]: (g, s, x) => this.drawCase(g, s, x),
    // uGearsRender.pas:1512 sprDynamite frame (Tag and 1, Tag shr 1) = raw index Tag in the 2-column sheet
    [TGearType.gtDynamite]: (g, s) => {
      s.sprite.setFrame(Math.min(g.Tag, 31))
      this.dynamiteSparks(g)
    },
    [TGearType.gtAirAttack]: (g, s, x, y) => this.drawPlane(g, s, x, y),
    ...flyerDrawers(() => this.scene),
    // uGearsRender.pas:1404 DrawSpriteRotatedF(sprBee, frame (RealTicks shr 5) mod 2, DxDy2Angle(dY, dX))
    [TGearType.gtBee]: (g, s) =>
      s.sprite
        .setFrame(frameIndex(this.scene, TSprite.sprBee, Math.trunc(this.scene.time.now / 32) % 2))
        .setAngle(dxDy2Angle(g)),
    // uGearsRender.pas:1451 knife: mirrored with its direction
    [TGearType.gtKnife]: (g, s) => s.sprite.setFlipX(g.dX.isNegative).setAngle(g.DirAngle),
    // uGearsRender.pas:1347 molotov: 8 frames cycling every 125 ms, mirrored with its direction
    [TGearType.gtMolotov]: (g, s) => {
      const dir = hwSign(g.dX)
      s.sprite
        .setFrame(
          frameIndex(this.scene, TSprite.sprMolotov, Math.trunc(this.scene.time.now / 125) % 8),
        )
        .setFlipX(dir < 0)
        .setAngle(g.DirAngle * dir)
    },
    // uGearsRender.pas:1359 ball: frame = Tag
    [TGearType.gtBall]: (g, s) => {
      s.sprite.setFrame(frameIndex(this.scene, TSprite.sprBalls, g.Tag)).setAngle(g.DirAngle)
    },
    // uGearsRender.pas:1405 DrawSprite(sprPHammer, x - 16, y - 50 + ((GameTicks shr 5) and 1) * 2)
    [TGearType.gtPickHammer]: (_g, s, _x, y) =>
      s.sprite.setY(y - 18 + ((vars.GameTicks >> 5) & 1) * 2),
    // uGearsRender.pas:1381 drill rocket: 2x2 frames, spinning while drilling (Pos = 1)
    [TGearType.gtDrill]: (g, s) => {
      const f = g.Pos === 1 ? (Math.trunc(this.scene.time.now / 32) + g.uid) % 4 : g.uid % 4
      s.sprite
        .setTexture((g.State & gsttmpFlag) === 0 ? "drill" : "airdrill", (f % 2) * 2 + (f >> 1))
        .setDisplaySize(32, 32)
        .setAngle(dxDy2Angle(g))
    },
    // uGearsRender.pas:1540 DrawSprite(sprParachute, x - 24, y - 48): canopy sits above the hog
    [TGearType.gtParachute]: (_g, s, _x, y) => s.sprite.setY(y - 24),
    // uGearsRender.pas:1598 walking (Pos 6) or getting up/down, mirrored with dX, turned with DirAngle
    [TGearType.gtCake]: (g, s) => {
      const dir = hwSign(g.dX)
      const walk = g.Pos === 6
      const spr = walk ? TSprite.sprCakeWalk : TSprite.sprCakeDown
      const frame = walk ? Math.trunc(vars.GameTicks / 40) % 6 : 5 - g.Pos
      s.sprite
        .setTexture(spriteKey(spr), frameIndex(this.scene, spr, frame))
        .setFlipX(dir < 0)
        .setAngle(g.DirAngle * dir + 90)
    },
    [TGearType.gtTardis]: (g, s, x, y) => drawTardis(g, s, x, y),
    [TGearType.gtIceGun]: (g, s) => drawIceGun(g, s),
    [TGearType.gtLandGun]: (g, s) => drawLandGun(g, s),
    // uGearsRender.pas:1361 portal: frame Tag until both portals are open, then 4 + Tag div 2
    [TGearType.gtPortal]: (g, s) => {
      const lg = g.LinkedGear
      const open = (g.Tag & 1) !== 0 && lg?.LinkedGear === g && (lg.Tag & 1) !== 0
      const dir = hwSign(g.dX)
      s.sprite
        .setFrame(frameIndex(this.scene, TSprite.sprPortal, open ? 4 + (g.Tag >> 1) : g.Tag))
        .setFlipX(dir < 0)
        .setAngle(g.DirAngle * dir)
    },
    [TGearType.gtGrave]: (g, s) =>
      s.sprite.setFrame(Math.trunc(this.scene.time.now / 128 + g.uid) & 15),
  }

  private drawKind(g: TGear, s: Shown, x: number, y: number): void {
    const draw = this.drawers[g.Kind]
    if (draw) draw(g, s, x, y)
    else if (flightSprites[g.Kind] !== undefined) s.sprite.setAngle(dxDy2Angle(g))
    else if (spinSprites[g.Kind] !== undefined) s.sprite.setAngle(g.DirAngle)
    this.drawInfo(g, s, x, y)
  }

  private drawCrosshair(): void {
    const g = vars.CurrentHedgehog?.Gear
    const show =
      g != null &&
      (g.State & gstHHDriven) !== 0 &&
      vars.CurAmmoGear === null &&
      (g.State & gstMoving) === 0 &&
      (g.Message & (gmLeft | gmRight)) === 0 // web addition: hidden while walking
    this.crosshair.setVisible(show).setScale(0.75)
    this.laser.update(g, show)
    if (!(show && g)) {
      this.syncOutline()
      return
    }
    // uGearsRender.pas:593 80 px along the aim (GetLaunchX/Y are 0), drawn 24 px of the 32 px frame
    const a = (g.Angle * Math.PI) / cMaxAngle
    const dir = g.dX.isNegative ? -1 : 1
    this.crosshair.setPosition(
      hwRound(g.X) + dir * Math.sin(a) * 80,
      hwRound(g.Y) - Math.cos(a) * 80,
    )
    this.syncOutline()
  }

  // white-filled, slightly larger copy behind the crosshair
  private syncOutline(): void {
    const c = this.crosshair
    this.crosshairOutline
      .setVisible(c.visible)
      .setPosition(c.x, c.y)
      .setScale(c.scale * 1.2)
      .setRotation(c.rotation)
  }

  // uWorld.pas:1844 target cursor: girder/rubber preview, else the crosshair, at the mouse position
  // keyboard/pad cursor in world coordinates, null = follow the mouse
  cursorOverride: { x: number; y: number } | null = null

  private drawTargetCursor(): void {
    const hh = vars.CurrentHedgehog
    const g = hh?.Gear
    const choosing = hh && g && (g.State & gstChooseTarget) !== 0 && vars.isCursorVisible
    const ammo = hh?.CurAmmoType
    const girder = ammo === TAmmoType.amGirder || ammo === TAmmoType.amRubber
    const ptr = this.scene.input.activePointer
    const p = this.cursorOverride
      ? { worldX: this.cursorOverride.x, worldY: this.cursorOverride.y }
      : ptr
    this.placing.setVisible(Boolean(choosing && girder))
    if (!choosing) return
    if (girder && hh) {
      const spr = ammo === TAmmoType.amGirder ? TSprite.sprAmGirder : TSprite.sprAmRubber
      this.placing
        .setTexture(spriteKey(spr), frameIndex(this.scene, spr, GetCurAmmoEntry(hh).Pos))
        .setPosition(p.worldX, p.worldY)
    } else {
      this.crosshair.setVisible(true).setScale(1).setPosition(p.worldX, p.worldY)
      this.syncOutline()
    }
  }

  // uWorld.pas RenderAttackBar (AttackBar = 2): segments along the aim while charging
  private drawPowerBar(): void {
    const g = vars.CurrentHedgehog?.Gear
    const n = g && vars.AttackBar === 2 ? Math.trunc((g.Power * 24) / cPowerDivisor) : -1
    for (const [i, seg] of this.power.entries()) seg.setVisible(i <= n)
    const last = this.shots.update(vars.CurrentTeam, n)
    this.lastShot.setVisible(n >= 0 && last !== undefined)
    if (!g || n < 0) return
    const a = (g.Angle * Math.PI) / cMaxAngle
    const tdx = (g.dX.isNegative ? -1 : 1) * Math.sin(a)
    const tdy = -Math.cos(a)
    // web addition: ring at the strength of the team's previous shot
    if (last !== undefined) {
      const r = 24 + last * 2
      this.lastShot.setPosition(hwRound(g.X) + tdx * r, hwRound(g.Y) + tdy * r)
    }
    for (let i = 0; i <= n; i++)
      (this.power[i] as GameObjects.Sprite)
        .setPosition(
          hwRound(g.X) + Math.round(tdx * (24 + i * 2)),
          hwRound(g.Y) + Math.round(tdy * (24 + i * 2)),
        )
        .setFrame(frameIndex(this.scene, TSprite.sprPower, i))
  }

  // uGearsRender.pas:60 DrawRopeLinesRQ + hook sprite (DrawRope)
  // plain two-pass lines only while the RopeNode texture is missing
  private drawRope(): void {
    const g = vars.CurAmmoGear
    const hog = g?.Hedgehog?.Gear
    const show = g?.Kind === TGearType.gtRope && hog != null
    const visible = show && (RopePoints.Count > 0 || !isZero(g.Elasticity))
    this.rope.clear()
    this.hook.setVisible(visible)
    if (!(visible && hog)) {
      this.nodes.hide()
      return
    }
    const pts = this.ropePts
    const n = RopePoints.Count
    for (let i = 0; i < n; i++) {
      const p = RopePoints.ar[i]
      if (p) this.ropePoint(i, hwRound(p.X), hwRound(p.Y))
    }
    this.ropePoint(n, hwRound(g.X), hwRound(g.Y))
    this.ropePoint(n + 1, hwRound(hog.X), hwRound(hog.Y))
    if (this.nodes.available) this.nodes.draw(pts, n + 2)
    else this.drawRopeLines(pts, n + 2, g.Tint >>> 8)
    const first = pts[0] as { x: number; y: number }
    const angle = RopePoints.Count > 0 ? RopePoints.HookAngle : dxDy2Angle(g)
    this.hook.setPosition(first.x, first.y).setAngle(angle)
  }

  // grow-only scratch polyline (valid up to the length passed along)
  private readonly ropePts: { x: number; y: number }[] = []
  private ropePoint(i: number, x: number, y: number): void {
    const p = this.ropePts[i]
    if (p) {
      p.x = x
      p.y = y
    } else {
      this.ropePts[i] = { x, y }
    }
  }

  private drawRopeLines(pts: readonly { x: number; y: number }[], n: number, tint: number): void {
    const dark =
      (Math.trunc((tint >>> 16) / 3) << 16) |
      (Math.trunc(((tint >> 8) & 0xff) / 3) << 8) |
      Math.trunc((tint & 0xff) / 3)
    for (const [width, color] of [
      [3, dark],
      [2, tint],
    ] as const) {
      this.rope.lineStyle(width, color).beginPath()
      for (let i = 0; i < n; i++)
        this.rope.lineTo((pts[i] as { x: number }).x, (pts[i] as { y: number }).y)
      this.rope.strokePath()
    }
  }

  private updateFinger(): void {
    const g = vars.CurrentHedgehog?.Gear ?? null
    const tag = g && this.shown.get(g)?.tag
    const hogTop = g ? hwRound(g.Y) : 0
    const tagTop = tag ? tag.y - tag.displayHeight : hogTop
    this.finger.update(g, tagTop)
    this.switcher.update(tagTop)
  }

  // sync sprites with the engine gear list
  private readonly seen = new Set<TGear>()
  update(): void {
    const seen = this.seen
    seen.clear()
    for (let g = vars.GearsList; g !== null; g = g.NextGear) {
      const s = this.shown.get(g) ?? this.create(g)
      if (!s) continue
      seen.add(g)
      const x = hwRound(g.X)
      const y = hwRound(g.Y)
      s.sprite.setPosition(x, y)
      this.drawKind(g, s, x, y)
    }
    for (const [g, s] of this.shown) {
      if (seen.has(g)) continue
      s.sprite.destroy()
      s.tag?.destroy()
      s.info?.destroy()
      s.gfx?.destroy()
      for (const o of [...Object.values(s.layers ?? {}), ...(s.extras ?? [])]) o.destroy()
      this.shown.delete(g)
    }
    this.updateFinger()
    this.drawCrosshair()
    this.drawTargetCursor()
    this.targetMark.update(this.scene.time.now)
    this.drawPowerBar()
    this.drawRope()
  }
}

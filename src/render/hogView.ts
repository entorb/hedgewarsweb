// Hedgehog poses, weapon hands and hats (uGearsRender.pas DrawHH, uStore.pas LoadHedgehogHat). View only.
// shortcut: hat fade (HatVisibility), chef hat (knife), frozen/poisoned/teleport/death poses, laser sight,
// pickhammer/blowtorch/jetpack/etc. poses (those weapons are not ported yet), "Reserved/" hats.
import type { GameObjects, Scene } from "phaser"
import {
  cMaxAngle,
  gmLeft,
  gmRight,
  gstAnimation,
  gstAttacked,
  gstDrowning,
  gstHHDriven,
  gstHHJumping,
  gstLoser,
  gstMoving,
  gstWinner,
} from "../engine/consts.ts"
import { hwFloat2Float, hwRound } from "../engine/fixed.ts"
import type { TGear } from "../engine/gears/gear.ts"
import { TAmmoType, TGearType, TSprite } from "../engine/types.ts"
import { vars } from "../engine/variables.ts"
import { frameIndex, queueSprite, spriteKey } from "./spriteStore.ts"
import { SpritesData } from "./sprites.ts"

const HAT_DIR = "data/Graphics/Hats"
// hats requested per scene: a failed load is not retried in this scene, a later scene retries it
const requested = new WeakMap<Scene, Set<string>>()

function requestedOf(scene: Scene): Set<string> {
  let keys = requested.get(scene)
  if (!keys) {
    keys = new Set()
    requested.set(scene, keys)
    scene.events.once("shutdown", () => requested.delete(scene))
  }
  return keys
}

// hat sheets are 32x32 frames (64x512 classic animated, 32/64 x 32 simple hats); loaded on first use
function hatTexture(scene: Scene, name: string): string | null {
  if (name === "NoHat") return null
  const key = `hat-${name}`
  if (scene.textures.exists(key)) return key
  const pending = requestedOf(scene)
  if (!pending.has(key)) {
    pending.add(key)
    scene.load.spritesheet(key, `${HAT_DIR}/${name}.png`, { frameWidth: 32, frameHeight: 32 })
    if (!scene.load.isLoading()) scene.load.start()
  }
  return null
}

// uGearsRender.pas:1486 DrawSpriteRotated(spr, hx, hy, sign, aangle) hands per selected ammo
const handSprites: Partial<Record<TAmmoType, TSprite>> = {
  [TAmmoType.amBazooka]: TSprite.sprHandBazooka,
  [TAmmoType.amMortar]: TSprite.sprHandMortar,
  [TAmmoType.amRope]: TSprite.sprHandRope,
  [TAmmoType.amShotgun]: TSprite.sprHandShotgun,
  [TAmmoType.amDEagle]: TSprite.sprHandDEagle,
  [TAmmoType.amGrenade]: TSprite.sprHandGrenade,
  [TAmmoType.amSkip]: TSprite.sprHandSkip,
  [TAmmoType.amClusterBomb]: TSprite.sprHandCluster,
  [TAmmoType.amDynamite]: TSprite.sprHandDynamite,
  [TAmmoType.amMine]: TSprite.sprHandMine,
}
const airHands = new Set([
  TAmmoType.amAirAttack,
  TAmmoType.amMineStrike,
  TAmmoType.amNapalm,
  TAmmoType.amDrillStrike,
])
const batAmmo = new Set([TAmmoType.amBaseballBat])

export const hogSprites = [
  ...Object.values(handSprites),
  TSprite.sprFirePunch,
  TSprite.sprHandAirAttack,
  TSprite.sprHandBaseball,
  TSprite.sprHandConstruction,
  TSprite.sprShotgun,
  TSprite.sprDEagle,
]

export const preloadHogSprites = (scene: Scene): void => {
  for (const s of hogSprites) queueSprite(scene, s, "")
}

interface Hand {
  spr: TSprite
  frame: number
  x: number
  y: number
  angle: number
  dir: number
  offX?: number // pivot offset (DrawSpritePivotedF)
  offY?: number
  above?: boolean
  framed?: boolean // DrawSpriteRotatedF/PivotedF: a frame of the sheet; else the whole texture (2·Width × 2·Height)
}

type Hat = "anim" | "static" | null

interface Pose {
  row: number | null // HHTexture row (Hedgehog.png), null = sprHHIdle animation
  step: number
  dir: number
  angle: number
  at: "sprite" | "body" // (x+1, y-3) or the plain gear position (rope)
  hat: Hat
  hand?: Hand
  hatAngle?: number // hat rotated with the rope pose
}

export interface HogLayers {
  hand: GameObjects.Sprite
  hat: GameObjects.Sprite
  tint: GameObjects.Sprite
}

export function createHogLayers(scene: Scene): HogLayers {
  const mk = (depth: number): GameObjects.Sprite =>
    scene.add.sprite(0, 0, "__DEFAULT").setDepth(depth).setVisible(false)
  return { hand: mk(4.9), hat: mk(5.5), tint: mk(5.6) }
}

const idlePose = (sign: number): Pose => ({
  row: null,
  step: 0,
  dir: sign,
  angle: 0,
  at: "sprite",
  hat: "anim",
})
const pose = (row: number, step: number, dir: number, hat: Hat = null): Pose => ({
  row,
  step,
  dir,
  angle: 0,
  at: "sprite",
  hat,
})

// DrawSpriteRotated*/Pivoted: the sprite center sits at (x,y) + R(dir * angle) * (dir * offX, offY)
function place(o: GameObjects.Sprite, h: Omit<Hand, "spr" | "frame">): void {
  const dir = h.dir === 0 ? 1 : h.dir
  const a = (dir * h.angle * Math.PI) / 180
  const ox = dir * (h.offX ?? 0)
  const oy = h.offY ?? 0
  o.setPosition(
    h.x + ox * Math.cos(a) - oy * Math.sin(a),
    h.y + ox * Math.sin(a) + oy * Math.cos(a),
  )
    .setAngle(dir * h.angle)
    .setFlipX(dir < 0)
}

// ammo selected, hog idle and aiming (uGearsRender.pas:861 and :955)
function aimPose(g: TGear, sign: number, scene: Scene): Pose {
  const ammo = g.Hedgehog?.CurAmmoType ?? TAmmoType.amNothing
  const sx = hwRound(g.X) + 1
  const sy = hwRound(g.Y) - 3
  const hx = sx - 1 + 8 * sign
  const hy = sy + 1
  const aangle = (g.Angle * 180) / cMaxAngle - 90
  const p = pose(0, 4, sign, "static")
  const spr = handSprites[ammo]
  if (spr !== undefined) p.hand = { spr, frame: 0, x: hx, y: hy, angle: aangle, dir: sign }
  else if (ammo === TAmmoType.amFirePunch)
    p.hand = {
      spr: TSprite.sprFirePunch,
      frame: Math.trunc(scene.time.now / 50) % 16,
      x: hx + 6 * sign + 1,
      y: hy - 5,
      angle: 0,
      dir: sign,
      framed: true,
    }
  else if (airHands.has(ammo))
    return {
      ...p,
      row: -1, // hidden: the hand sprite is the whole hog
      hat: null,
      hand: { spr: TSprite.sprHandAirAttack, frame: 0, x: sx, y: sy + 3, angle: 0, dir: sign },
    }
  else if (ammo === TAmmoType.amGirder || ammo === TAmmoType.amRubber) {
    if ((g.State & gstMoving) === 0)
      p.hand = {
        spr: TSprite.sprHandConstruction,
        frame: 0,
        x: hx,
        y: hy,
        angle: aangle,
        dir: sign,
      }
  } else if (batAmmo.has(ammo)) {
    p.step = 5
    p.hand = pivotedBat(g, sign, 0)
  }
  return p
}

// uGearsRender.pas:1197 baseball bat swing (DrawSpritePivotedF pivot -8,1)
function pivotedBat(g: TGear, sign: number, frame: number): Hand {
  const sx = hwRound(g.X) + 1
  const sy = hwRound(g.Y) - 3
  return {
    spr: TSprite.sprHandBaseball,
    frame,
    x: sx + 9 * sign,
    y: sy + 2,
    angle: (g.Angle * 180) / cMaxAngle - 90,
    dir: sign,
    offX: -8,
    offY: 1,
    above: true,
    framed: true,
  }
}

// uGearsRender.pas:602 pose while the hog's ammo gear is active
function ammoGearPose(g: TGear, cur: TGear, sign: number): Pose | null {
  const sx = hwRound(g.X) + 1
  const sy = hwRound(g.Y) - 3
  const hx = sx - 1 + 8 * sign
  const aangle = (g.Angle * 180) / cMaxAngle - 90
  switch (cur.Kind) {
    case TGearType.gtRope: {
      const left = hwRound(g.X) < hwRound(cur.X)
      const dir = left ? 1 : -1
      const dAngle = left ? 0 : 180
      const hook = (Math.atan2(hwFloat2Float(cur.dY), hwFloat2Float(cur.dX)) * 180) / Math.PI
      return {
        row: 1,
        step: 0,
        dir,
        angle: hook + dAngle,
        at: "body",
        hat: "static",
        hatAngle: dir * hook + (left ? 180 : 0),
      }
    }
    case TGearType.gtShotgunShot: {
      const spr = (cur.State & gstAnimation) === 0 ? TSprite.sprHandShotgun : TSprite.sprShotgun
      const p = pose(0, 4, sign, "static")
      p.hand = { spr, frame: 0, x: hx, y: sy + 1, angle: aangle, dir: sign }
      return p
    }
    case TGearType.gtDEagleShot: {
      const p = pose(0, 4, sign, "static")
      p.hand = { spr: TSprite.sprDEagle, frame: 0, x: hx, y: sy + 1, angle: aangle, dir: sign }
      return p
    }
    case TGearType.gtShover: {
      const p = pose(0, 5, sign, "static")
      p.hand = pivotedBat(g, sign, cur.Tag)
      return p
    }
    case TGearType.gtParachute:
      return { ...idlePose(cur.Tag), row: null, hat: "static" }
    default:
      return null
  }
}

// uGearsRender.pas:421-1070 reduced to the ported weapons
export function choosePose(scene: Scene, g: TGear): Pose {
  const sign = g.dX.isNegative ? -1 : 1
  const st = g.State
  if ((st & gstDrowning) !== 0) return pose(1, 7, sign)
  if ((st & gstLoser) !== 0) return pose(2, 3, sign)
  if ((st & gstWinner) !== 0) return pose(2, 0, sign)
  const hh = g.Hedgehog
  if (!((st & gstHHDriven) !== 0 && hh === vars.CurrentHedgehog)) {
    if ((st & gstHHJumping) !== 0) return pose(1, 1, sign, "static")
    return idlePose(sign)
  }
  const cur = vars.CurAmmoGear
  if (cur) return ammoGearPose(g, cur, sign) ?? idlePose(sign)
  if ((st & gstHHJumping) !== 0) return pose(1, 1, sign, "static")
  if ((g.Message & (gmLeft | gmRight)) !== 0 && !vars.isCursorVisible)
    return pose(0, (hh?.visStepPos ?? 0) >> 1, sign, "static")
  if ((st & (gstAnimation | gstAttacked)) !== 0) return idlePose(sign)
  return aimPose(g, sign, scene)
}

// frame + vertical bob of the hat sheet; simple one-row hats bob instead of animating (uGearsRender.pas:1097)
function hatFrame(
  scene: Scene,
  key: string,
  g: TGear,
  animated: boolean,
): [number, number, number] {
  const src = scene.textures.get(key).source[0]
  const cols = src ? Math.max(1, Math.floor(src.width / 32)) : 1
  const rows = src ? Math.max(1, Math.floor(src.height / 32)) : 1
  const t = (Math.trunc(scene.time.now / 128) + g.Pos) % 19
  const bob = animated && rows === 1 ? ({ 2: 1, 7: 1, 12: 1, 16: -1 }[t] ?? 0) : 0
  const frame = animated && rows > 1 ? (t % rows) * cols + Math.trunc(t / rows) : 0
  return [frame, bob, cols === 2 && rows === 1 ? 1 : 0]
}

function showHat(scene: Scene, layers: HogLayers, g: TGear, p: Pose): void {
  const key = p.hat ? hatTexture(scene, g.Hedgehog?.Hat ?? "NoHat") : null
  layers.hat.setVisible(key !== null)
  layers.tint.setVisible(false)
  if (!(key && p.hat)) return
  const [frame, bob, tinted] = hatFrame(scene, key, g, p.hat === "anim")
  const at = { x: hwRound(g.X) + 1, y: hwRound(g.Y) - 8 + bob, angle: p.hatAngle ?? 0, dir: p.dir }
  if (p.hatAngle !== undefined)
    Object.assign(at, { x: hwRound(g.X), y: hwRound(g.Y), offX: -1, offY: -6 })
  place(layers.hat, at)
  layers.hat.setTexture(key, frame)
  if (tinted === 0) return
  // two-frame simple hat: second frame is tinted with the clan color
  place(layers.tint, at)
  layers.tint
    .setTexture(key, 1)
    .setTint(g.Hedgehog?.Team.Clan?.Color ?? 0xff_ff_ff)
    .setVisible(true)
}

// applies the pose to the hog sprite, hand and hat of one hedgehog
export function drawHogLayers(
  scene: Scene,
  g: TGear,
  base: GameObjects.Sprite,
  layers: HogLayers,
): void {
  const p = choosePose(scene, g)
  const bx = p.at === "body" ? hwRound(g.X) : hwRound(g.X) + 1
  const by = p.at === "body" ? hwRound(g.Y) : hwRound(g.Y) - 3
  base.setVisible(p.row !== -1)
  if (p.row === null) {
    base.setTexture("hhidle", colMajor((Math.trunc(scene.time.now / 128) + g.Pos) % 19, 16, 2))
  } else if (p.row >= 0) {
    base.setTexture("hhwalk", p.row * 8 + p.step)
  }
  base
    .setPosition(bx, by)
    .setFlipX(p.dir < 0)
    .setAngle(p.at === "body" ? p.angle : 0)
  if (p.hand) {
    const spr = p.hand.spr
    const d = SpritesData[spr] as (typeof SpritesData)[number]
    layers.hand.setDepth(p.hand.above ? 5.2 : 4.9).setVisible(true)
    if (p.hand.framed)
      layers.hand.setTexture(spriteKey(spr), frameIndex(scene, spr, p.hand.frame)).setScale(1)
    else layers.hand.setTexture(spriteKey(spr), "__BASE").setDisplaySize(d.w * 2, d.h * 2)
    place(layers.hand, p.hand)
  } else {
    layers.hand.setVisible(false)
  }
  showHat(scene, layers, g, p)
}

// Pascal sprite frames run down the first column, Phaser numbers row-major
const colMajor = (frame: number, rows: number, cols: number): number =>
  (frame % rows) * cols + Math.trunc(frame / rows)

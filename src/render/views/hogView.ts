// Hedgehog poses, weapon hands and hats (uGearsRender.pas DrawHH, uStore.pas LoadHedgehogHat). View only.
// shortcut: frozen/poisoned/teleport/death poses, laser sight,
// pickhammer/blowtorch/jetpack/etc. poses (those weapons are not ported yet), "Reserved/" hats.
import type { GameObjects, Scene } from "phaser"
import { teamColor } from "../../data/teamColor.ts"
import { GetCurAmmoEntry } from "../../engine/ammos.ts"
import {
  ammoprop_AltUse,
  ammoprop_AttackInMove,
  ammoprop_ShowSelIcon,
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
} from "../../engine/consts.ts"
import { hwFloat2Float, hwRound } from "../../engine/fixed.ts"
import type { TGear } from "../../engine/gears/gear.ts"
import { TAmmoType, TGearType, THogEffect, TSprite } from "../../engine/types.ts"
import { vars } from "../../engine/variables.ts"
import { frameIndex, queueSprite, spriteKey } from "../assets/spriteStore.ts"
import { SpritesData } from "../assets/sprites.ts"
import { extraGearPose, ICE_FRAME, smokeAngle } from "./hogGearPoses.ts"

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
  [TAmmoType.amKnife]: TSprite.sprHandKnife,
  [TAmmoType.amSnowball]: TSprite.sprHandSnowball,
  [TAmmoType.amMolotov]: TSprite.sprHandMolotov,
  [TAmmoType.amBallgun]: TSprite.sprHandBallgun,
  [TAmmoType.amDrill]: TSprite.sprHandDrill,
  [TAmmoType.amWatermelon]: TSprite.sprHandMelon,
  [TAmmoType.amHellishBomb]: TSprite.sprHandHellish,
  [TAmmoType.amGasBomb]: TSprite.sprHandCheese,
  [TAmmoType.amAirMine]: TSprite.sprHandAirMine,
  [TAmmoType.amSMine]: TSprite.sprHandSMine,
  [TAmmoType.amBlowTorch]: TSprite.sprHandBlowTorch,
  [TAmmoType.amCake]: TSprite.sprHandCake,
  [TAmmoType.amLandGun]: TSprite.sprHandLandGun,
  [TAmmoType.amIceGun]: TSprite.sprIceGun,
}
// frame sheets (DrawSpriteRotatedF): sprite + animation frame from the render clock
const animHandSprites: Partial<Record<TAmmoType, TSprite>> = {
  [TAmmoType.amBee]: TSprite.sprHandBee,
  [TAmmoType.amFlamethrower]: TSprite.sprHandFlamethrower,
  [TAmmoType.amVampiric]: TSprite.sprHandVamp,
  [TAmmoType.amSineGun]: TSprite.sprHandSineGun,
  [TAmmoType.amSniperRifle]: TSprite.sprSniperRifle,
  [TAmmoType.amPortalGun]: TSprite.sprPortalGun,
}

function animHandFrame(ammo: TAmmoType, g: TGear, now: number, sign: number): number {
  switch (ammo) {
    case TAmmoType.amSineGun:
      return 73 + ((sign * Math.trunc(now / 73)) % 8)
    case TAmmoType.amSniperRifle:
      return 0
    case TAmmoType.amPortalGun: {
      const w = g.Hedgehog ? GetCurAmmoEntry(g.Hedgehog) : null
      return w && (w.Timer & 2) === 0 ? 1 + w.Pos : 0
    }
    default:
      return Math.trunc(now / 125) % 4
  }
}
const airHands = new Set<TAmmoType>([
  TAmmoType.amAirAttack,
  TAmmoType.amMineStrike,
  TAmmoType.amNapalm,
  TAmmoType.amDrillStrike,
])
// whole-hog sprites replacing the body (uGearsRender.pas:973-983)
const wholeHog: Partial<Record<TAmmoType, [TSprite, number]>> = {
  [TAmmoType.amWhip]: [TSprite.sprWhip, 0],
  [TAmmoType.amHammer]: [TSprite.sprHammer, 1],
}
const batAmmo = new Set<TAmmoType>([TAmmoType.amBaseballBat])
// whole-hog replacements drawn with DrawSpriteRotatedF in Pascal (frame 0); the air hand is not framed
const framedHides = new Set<TSprite>([TSprite.sprTeleport, TSprite.sprWhip, TSprite.sprHammer])

export const hogSprites = [
  ...Object.values(handSprites),
  ...Object.values(animHandSprites),
  TSprite.sprHandPlane,
  TSprite.sprKamikaze,
  TSprite.sprTeleport,
  TSprite.sprFirePunch,
  TSprite.sprHandSeduction,
  TSprite.sprWhip,
  TSprite.sprHammer,
  TSprite.sprHandAirAttack,
  TSprite.sprHandBaseball,
  TSprite.sprHandConstruction,
  TSprite.sprShotgun,
  TSprite.sprDEagle,
  TSprite.sprHandResurrector,
  TSprite.sprBlowTorch,
  TSprite.sprSmokeWhite,
]

export const preloadHogSprites = (scene: Scene): void => {
  for (const s of hogSprites) queueSprite(scene, s, "")
}

export interface Hand {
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

export interface Pose {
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
  smoke: GameObjects.Sprite
  ice: GameObjects.Sprite
  selBg: GameObjects.Graphics
  sel: GameObjects.Sprite
}

export function createHogLayers(scene: Scene): HogLayers {
  const mk = (depth: number): GameObjects.Sprite =>
    scene.add.sprite(0, 0, "__DEFAULT").setDepth(depth).setVisible(false)
  const selBg = scene.add.graphics().setDepth(5.8).setVisible(false)
  return {
    hand: mk(4.9),
    hat: mk(5.5),
    tint: mk(5.6),
    smoke: mk(5.0),
    ice: mk(5.7),
    selBg,
    sel: mk(5.9),
  }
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

// selected ammo whose sprite replaces the whole hog (hand sprite only, body row hidden)
function wholeHogPose(ammo: TAmmoType, sx: number, sy: number, sign: number): Pose | null {
  const hide = (spr: TSprite, dx: number, dy: number): Pose => ({
    ...pose(-1, 0, sign),
    hand: {
      spr,
      frame: 0,
      x: sx + dx * sign,
      y: sy + dy,
      angle: 0,
      dir: sign,
      framed: framedHides.has(spr),
    },
  })
  const wh = wholeHog[ammo]
  if (wh) return hide(wh[0], wh[1], 0)
  if (ammo === TAmmoType.amKamikaze) return pose(1, 5, sign, "static")
  if (ammo === TAmmoType.amTeleport || ammo === TAmmoType.amPiano)
    return hide(TSprite.sprTeleport, 0, 0)
  if (airHands.has(ammo)) return hide(TSprite.sprHandAirAttack, 0, 3)
  return null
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
  const animSpr = animHandSprites[ammo]
  // knife: DrawSpriteRotatedF in Pascal (frame 0)
  if (spr !== undefined)
    p.hand = {
      spr,
      frame: 0,
      x: hx,
      y: hy,
      angle: aangle,
      dir: sign,
      framed: spr === TSprite.sprHandKnife,
    }
  else if (animSpr !== undefined) {
    const frame = animHandFrame(ammo, g, scene.time.now, sign)
    p.hand = { spr: animSpr, frame, x: hx, y: hy, angle: aangle, dir: sign, framed: true }
  } else if (ammo === TAmmoType.amFirePunch)
    p.hand = {
      spr: TSprite.sprFirePunch,
      frame: Math.trunc(scene.time.now / 50) % 16,
      x: hx + 6 * sign + 1,
      y: hy - 5,
      angle: 0,
      dir: sign,
      framed: true,
    }
  else if (ammo === TAmmoType.amSeduction) {
    if ((g.State & gstMoving) === 0)
      p.hand = { spr: TSprite.sprHandSeduction, frame: 0, x: hx, y: hy, angle: aangle, dir: sign }
  } else if (wholeHogPose(ammo, sx, sy, sign)) return wholeHogPose(ammo, sx, sy, sign) as Pose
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

// uGearsRender.pas:362 crouch, then the kamikaze flight frames (hog body hidden)
function kamikazePose(
  cur: TGear,
  c: { sx: number; sy: number; sign: number; aangle: number },
): Pose {
  if (cur.Pos === 0) return pose(1, 6, c.sign, "static")
  const hand = {
    spr: TSprite.sprKamikaze,
    frame: cur.Pos - 1,
    x: c.sx - 1,
    y: c.sy + 3,
    angle: c.aangle,
    dir: c.sign,
    framed: true,
  }
  return { ...pose(-1, 0, c.sign), hand }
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
    case TGearType.gtRCPlane: {
      const p = pose(0, 4, sign, "static")
      p.hand = { spr: TSprite.sprHandPlane, frame: 0, x: hx + 1, y: sy + 1, angle: 0, dir: sign }
      return p
    }
    case TGearType.gtTeleport:
      return { ...pose(-1, 0, sign), hat: null } // hidden: gtTeleport draws the vanish/appear frames
    case TGearType.gtKamikaze:
      return kamikazePose(cur, { sx, sy, sign, aangle })
    case TGearType.gtParachute:
      return { ...idlePose(cur.Tag), row: null, hat: "static" }
    default:
      return extraGearPose(cur, { g, sx, sy, sign, aangle })
  }
}

// uGearsRender.pas:421-1070 reduced to the ported weapons
// uGearsRender.pas:46 thawing hog stands stiff, fully frozen one is an ice block
const frozenPose = (frozen: number, sign: number): Pose | null => {
  if (frozen >= 150_000) return pose(2, 4, sign)
  if (frozen <= 0) return null
  return pose(0, 0, sign, frozen < 256 ? "static" : null)
}

const restPose = (st: number, sign: number): Pose =>
  (st & gstHHJumping) === 0 ? idlePose(sign) : pose(1, 1, sign, "static")

export function choosePose(scene: Scene, g: TGear): Pose {
  const sign = g.dX.isNegative ? -1 : 1
  const st = g.State
  if ((st & gstDrowning) !== 0) return pose(1, 7, sign)
  if ((st & gstLoser) !== 0) return pose(2, 3, sign)
  if ((st & gstWinner) !== 0) return pose(2, 0, sign)
  const hh = g.Hedgehog
  const iced = frozenPose(hh?.Effects[THogEffect.heFrozen] ?? 0, sign)
  if (iced) return iced
  if (!((st & gstHHDriven) !== 0 && hh === vars.CurrentHedgehog)) return restPose(st, sign)
  return drivenPose(scene, g, sign)
}

function drivenPose(scene: Scene, g: TGear, sign: number): Pose {
  const st = g.State
  const hh = g.Hedgehog
  const cur = vars.CurAmmoGear
  if (cur && cur.Kind !== TGearType.gtTardis) return ammoGearPose(g, cur, sign) ?? idlePose(sign)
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

// uGearsRender.pas:1083 HatVisibility grows/shrinks 0.2 per drawn frame and scales the hat texture
// (view-side state: the engine hog is never mutated)
const hatScale = new WeakMap<object, number>()

function fadeHat(hog: object | null | undefined, visible: boolean): number {
  if (!hog) return visible ? 1 : 0
  const now = hatScale.get(hog) ?? 0
  const next = visible ? Math.min(1, now + 0.2) : Math.max(0, now - 0.2)
  hatScale.set(hog, next)
  return next
}

// uGearsRender.pas:410 the knife turns the current hog's hat into the chef hat
function hatName(g: TGear): string {
  const hog = g.Hedgehog
  if (hog?.CurAmmoType === TAmmoType.amKnife && hog === vars.CurrentHedgehog) return "Reserved/chef"
  return hog?.Hat ?? "NoHat"
}

function showHat(scene: Scene, layers: HogLayers, g: TGear, p: Pose): void {
  const scale = fadeHat(g.Hedgehog, p.hat !== null)
  if (p.row === -1) hatScale.set(g.Hedgehog ?? g, 0)
  const key = scale > 0 && p.row !== -1 ? hatTexture(scene, hatName(g)) : null
  layers.hat.setVisible(key !== null)
  layers.tint.setVisible(false)
  if (!key) return
  const kind = p.hat ?? "static"
  const [frame, bob, tinted] = hatFrame(scene, key, g, kind === "anim")
  const at = { x: hwRound(g.X) + 1, y: hwRound(g.Y) - 8 + bob, angle: p.hatAngle ?? 0, dir: p.dir }
  if (p.hatAngle !== undefined)
    Object.assign(at, { x: hwRound(g.X), y: hwRound(g.Y), offX: -1, offY: -6 })
  place(layers.hat, at)
  layers.hat.setTexture(key, frame).setScale(scale)
  if (tinted === 0) return
  // two-frame simple hat: second frame is tinted with the clan color
  place(layers.tint, at)
  layers.tint
    .setTexture(key, 1)
    .setScale(scale)
    .setTint(teamColor(g.Hedgehog?.Team))
    .setVisible(true)
}

// poisoned smoke ring and thawing ice (uGearsRender.pas:462, :1284)
function showOverlays(scene: Scene, g: TGear, layers: HogLayers): void {
  const eff = g.Hedgehog?.Effects
  const sx = hwRound(g.X) + 1
  const sy = hwRound(g.Y) - 3
  const sign = g.dX.isNegative ? -1 : 1
  const poisoned = (eff?.[THogEffect.hePoisoned] ?? 0) !== 0
  layers.smoke.setVisible(poisoned)
  if (poisoned) {
    layers.smoke
      .setTexture(spriteKey(TSprite.sprSmokeWhite), frameIndex(scene, TSprite.sprSmokeWhite, 2))
      .setScale(1)
      .setPosition(sx, sy)
      .setAngle(smokeAngle(scene.time.now))
      .setTint(0x00_ff_40)
      .setAlpha(0.25)
  }
  const frozen = eff?.[THogEffect.heFrozen] ?? 0
  const off = Math.min(32, frozen >> 3)
  const iced = frozen > 0 && frozen < 150_000 && off > 0
  layers.ice.setVisible(iced)
  if (!iced) return
  layers.ice
    .setTexture("hhwalk", ICE_FRAME)
    .setCrop(0, 32 - off, 32, off)
    .setPosition(sx + 2 * sign, sy)
    .setFlipX(sign < 0)
    .setAlpha(Math.min(255, 127 + Math.trunc(frozen / 800)) / 255)
}

const ALT_KINDS = new Set<TGearType>([TGearType.gtJetpack, TGearType.gtRope, TGearType.gtParachute])

// uGearsRender.pas:178 DrawSelectedWeapon: ammo icon next to the driven hog, or the alt-use icon during jetpack/rope/parachute
function selectedIcon(
  g: TGear,
  sx: number,
  sy: number,
): { x: number; y: number; ammo: number } | null {
  const hh = g.Hedgehog
  if (!hh || (g.State & gstHHDriven) === 0 || (g.State & gstAttacked) !== 0) return null
  const props = (vars.Ammoz[hh.CurAmmoType] as (typeof vars.Ammoz)[number]).Ammo.Propz
  const cur = vars.CurAmmoGear
  if (cur) {
    if (!ALT_KINDS.has(cur.Kind) || (props & ammoprop_AltUse) === 0) return null
    return { x: sx, y: sy, ammo: hh.CurAmmoType }
  }
  const noMove = (props & ammoprop_AttackInMove) === 0 && (g.State & gstMoving) !== 0
  if ((props & ammoprop_ShowSelIcon) === 0 || noMove) return null
  return { x: g.dX.isNegative ? sx - 61 : sx, y: sy - 64, ammo: hh.CurAmmoType }
}

function showSelected(scene: Scene, g: TGear, layers: HogLayers): void {
  const i = selectedIcon(g, hwRound(g.X) + 1, hwRound(g.Y) - 3)
  layers.selBg.clear().setVisible(i !== null)
  layers.sel.setVisible(i !== null)
  if (!i) return
  // ropeIconTex: 28x28 white-bordered near-black round rect at (+16,+16); sprite centered at (+30,+30)
  layers.selBg
    .fillStyle(0x0d_0d_0d)
    .fillRoundedRect(i.x + 16, i.y + 16, 28, 28, 6)
    .lineStyle(2, 0xff_ff_ff)
    .strokeRoundedRect(i.x + 17, i.y + 17, 26, 26, 5)
  layers.sel
    .setTexture(spriteKey(TSprite.sprAMAmmos), frameIndex(scene, TSprite.sprAMAmmos, i.ammo - 1))
    .setScale(0.75)
    .setPosition(i.x + 30, i.y + 30)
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
  showOverlays(scene, g, layers)
  showSelected(scene, g, layers)
}

// Pascal sprite frames run down the first column, Phaser numbers row-major
const colMajor = (frame: number, rows: number, cols: number): number =>
  (frame % rows) * cols + Math.trunc(frame / rows)

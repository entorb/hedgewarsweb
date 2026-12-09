// Port of uGearsHandlersMess.pas: hitscan guns (shotgun; deagle, sniper follow).
import {
  CheckAllGearsLineCollision,
  CheckCoordInWater,
  ClearHitOrder,
  DeleteCI,
} from "../../collisions.ts"
import {
  cShotgunRadius,
  gfSolidLand,
  gstAnimation,
  gstCollision,
  gstDrowning,
  gstMoving,
  gstWinner,
  lfLandMask,
} from "../../consts.ts"
import { emit, PlaySound } from "../../events.ts"
import {
  Distance,
  hwAbs,
  hwAdd,
  hwEq,
  type hwFloat,
  hwFloat2Float,
  hwGt,
  hwMul,
  hwMulI,
  hwNeg,
  hwRound,
  hwSqr,
  hwSub,
  SignAs,
} from "../../fixed.ts"
import { _0_1, _0_01, _0_25, cHHKick } from "../../fixedConsts.ts"
import { DrawExplosion, DrawTunnel } from "../../land/graphics.ts"
import { landState } from "../../land/land.ts"
import {
  TAmmoType,
  TDamageSource,
  TGearType,
  THogEffect,
  TSound,
  TVisualGearType,
  TWorldEdge,
} from "../../types.ts"
import { vars } from "../../variables.ts"
import { AddVisualGear } from "../../visual/visualGears.ts"
import type { TGear, THedgehog } from "../gear.ts"
import { AfterAttack } from "../hedgehog.ts"
import { DeleteGear } from "../list.ts"
import {
  AmmoShoveLine,
  ApplyDamage,
  CheckCollision,
  CheckGearDrowning,
  ModifyDamage,
  WorldWrap,
} from "../utils.ts"

// uGearsHandlersMess.pas:1173
export function doStepShotIdle(Gear: TGear): void {
  vars.AllInactive = false
  if (Gear.Kind === TGearType.gtMinigunBullet) {
    DeleteGear(Gear)
    return
  }
  Gear.Timer++
  if (Gear.Timer > 75) {
    DeleteGear(Gear)
    AfterAttack()
  }
}

// kinds a shotgun blast pushes and damages (uGearsUtils.pas ShotgunShot first case branch)
const shotgunTargets = new Set([
  TGearType.gtHedgehog,
  TGearType.gtMine,
  TGearType.gtSMine,
  TGearType.gtAirMine,
  TGearType.gtKnife,
  TGearType.gtCase,
  TGearType.gtTarget,
  TGearType.gtExplosives,
])

// damage of a blast at Gear on t: Manhattan prefilter, then circular falloff
function blastDamage(Gear: TGear, t: TGear): number {
  const r = Gear.Radius + t.Radius
  const dx = hwAbs(hwSub(Gear.X, t.X))
  const dy = hwAbs(hwSub(Gear.Y, t.Y))
  if (r - hwRound(hwAdd(dx, dy)) <= 0) return 0
  const dist = hwRound(Distance(dx, dy))
  return ModifyDamage(Math.min(r - dist, Gear.Boom), t)
}

// push and damage one target (uGearsUtils.pas ShotgunShot)
function shotgunHit(Gear: TGear, t: TGear, dmg: number): void {
  if (t.Kind !== TGearType.gtHedgehog || t.Hedgehog?.Effects[THogEffect.heInvulnerable] === 0) {
    ApplyDamage(t, Gear.Hedgehog, dmg, TDamageSource.dsBullet)
  } else {
    Gear.State |= gstWinner
  }
  DeleteCI(t)
  t.dX = hwAdd(hwAdd(t.dX, hwMul(hwMulI(Gear.dX, dmg), _0_01)), SignAs(cHHKick, Gear.dX))
  t.dY = hwAdd(t.dY, hwMul(hwMulI(Gear.dY, dmg), _0_01))
  t.State |= gstMoving
  if (t.Kind === TGearType.gtKnife) t.State &= ~gstCollision
  t.Active = true
  vars.FollowGear = t
  if (t.Kind === TGearType.gtAirMine) {
    t.Tag = 1
    t.FlightTime = 5000
  }
}

// uGearsUtils.pas ShotgunShot
function ShotgunShot(Gear: TGear): void {
  Gear.Radius = cShotgunRadius
  for (let t = vars.GearsList; t !== null; t = t.NextGear) {
    const dmg =
      shotgunTargets.has(t.Kind) || t.Kind === TGearType.gtGrave ? blastDamage(Gear, t) : 0
    if (dmg <= 0) continue
    if (t.Kind === TGearType.gtGrave) {
      t.dY = hwNeg(_0_1) // assignment, not t.dY - 0.1
      t.Active = true
    } else {
      shotgunHit(Gear, t, dmg)
    }
  }
  if ((landState.GameFlags & gfSolidLand) === 0) {
    emit({
      type: "landChanged",
      rect: DrawExplosion(hwRound(Gear.X), hwRound(Gear.Y), cShotgunRadius),
    })
  }
}

// uGearsHandlersMess.pas:1204 a shot passing over a mine/crate/barrel/... detonates there
interface Pt {
  X: TGear["X"]
  Y: TGear["Y"]
}

function ShotgunLineHitHelp(Gear: TGear, from: Pt, to: Pt): boolean {
  const hits = CheckAllGearsLineCollision(Gear, from.X, from.Y, to.X, to.Y)
  for (let i = hits.Count - 1; i >= 0; i--) {
    const h = hits.ar[i] as TGear
    if (h.Kind === TGearType.gtHedgehog || !shotgunTargets.has(h.Kind)) continue
    Gear.X = h.X
    Gear.Y = h.Y
    ShotgunShot(Gear)
    Gear.doStep = doStepShotIdle
    return true
  }
  return false
}

// one 100-step march iteration of doStepShotgunShot; true = stop the handler
function shotgunMarch(Gear: TGear, o: Pt): boolean {
  if (Gear.Tag === 0) {
    Gear.X = hwAdd(Gear.X, Gear.dX)
    Gear.Y = hwAdd(Gear.Y, Gear.dY)
  }
  const tmpX = Gear.X
  const tmpY = Gear.Y
  if (Gear.PortalCounter < 30 && WorldWrap(Gear)) {
    Gear.PortalCounter++
    if (ShotgunLineHitHelp(Gear, o, { X: tmpX, Y: tmpY })) return true
    o.X = Gear.X
    o.Y = Gear.Y
  }
  CheckCollision(Gear)
  if ((Gear.State & gstCollision) !== 0) {
    if (Gear.Tag === 0) {
      // align the shot with the land to give portals a chance to catch it
      Gear.X = hwAdd(Gear.X, hwMulI(Gear.dX, 2))
      Gear.Y = hwAdd(Gear.Y, hwMulI(Gear.dY, 2))
      Gear.Tag = 1
    } else {
      Gear.X = hwAdd(Gear.X, hwMulI(Gear.dX, 6))
      Gear.Y = hwAdd(Gear.Y, hwMulI(Gear.dY, 6))
      ShotgunShot(Gear)
      Gear.doStep = doStepShotIdle
    }
    return true
  }
  Gear.Tag = 0
  CheckGearDrowning(Gear)
  if ((Gear.State & gstDrowning) !== 0) {
    Gear.doStep = doStepShotIdle
    return true
  }
  return false
}

// uGearsHandlersMess.pas:1228 (first the fire delay, then 100 pixel steps per tick)
export function doStepShotgunShot(Gear: TGear): void {
  vars.AllInactive = false
  if ((Gear.State & gstAnimation) === 0) {
    Gear.Timer--
    if (Gear.Timer === 0) {
      PlaySound(TSound.sndShotgunFire)
      // shortcut: CreateShellForGear (vgtShell casing) not ported, visual only
      Gear.State |= gstAnimation
    }
    return
  }
  const hhGear = Gear.Hedgehog?.Gear ?? null
  if (hhGear === null || (hhGear.State & gstMoving) !== 0) {
    DeleteGear(Gear)
    AfterAttack()
    return
  }
  Gear.Timer++
  const o = { X: Gear.X, Y: Gear.Y }
  for (let i = 100; i > 0; i--) {
    if (shotgunMarch(Gear, o)) return
  }
  ShotgunLineHitHelp(Gear, o, Gear)
  const s = landState
  if ((hwRound(Gear.X) & s.LAND_WIDTH_MASK) !== 0 || (hwRound(Gear.Y) & s.LAND_HEIGHT_MASK) !== 0)
    Gear.doStep = doStepShotIdle
}

const ammoz = (a: TAmmoType) => vars.Ammoz[a] as (typeof vars.Ammoz)[number]

// ---- Desert Eagle (and sniper rifle, minigun later): doStepBulletWork ----

const bulletTrailLifetime = 200

// uGearsHandlersMess.pas spawnBulletTrail (render-only, floats like Pascal `real`)
function spawnBulletTrail(
  Bullet: TGear,
  bulletX: hwFloat,
  bulletY: hwFloat,
  fadeIn: boolean,
): void {
  const hhGear = vars.CurrentHedgehog?.Gear as TGear
  // GetLaunchX/Y are 0 in 1.0.3
  const o =
    Bullet.PortalCounter === 0
      ? { X: hhGear.X, Y: hhGear.Y }
      : { X: Bullet.Elasticity, Y: Bullet.Friction }
  let fromX = hwFloat2Float(o.X)
  let fromY = hwFloat2Float(o.Y)
  let toX = hwFloat2Float(bulletX)
  let toY = hwFloat2Float(bulletY)
  let dX = toX - fromX
  let dY = toY - fromY
  let bLength = Math.hypot(dX, dY)
  dX /= bLength
  dY /= bLength
  let steps = 1
  const stepLength = 12
  if (fadeIn) {
    steps = 10
    fromX += dX * 45
    fromY += dY * 45
    bLength -= 45
  }
  for (let i = 0; i < steps; i++) {
    if (i < steps - 1) {
      toX = fromX + dX * Math.min(stepLength, bLength)
      toY = fromY + dY * Math.min(stepLength, bLength)
    } else if (steps > 1) {
      toX = fromX + dX * bLength
      toY = fromY + dY * bLength
    }
    if (bLength > 0)
      addTrailSegment({ fromX, fromY, toX, toY }, Math.trunc((0xff * (i + 1)) / steps))
    if (i < steps - 1) {
      fromX = toX
      fromY = toY
      bLength -= stepLength
    }
  }
}

// one vgtLineTrail from -> to, extended far out when it leaves the map over open air
function addTrailSegment(
  seg: { fromX: number; fromY: number; toX: number; toY: number },
  alpha: number,
): void {
  const vg = AddVisualGear(
    Math.round(seg.fromX),
    Math.round(seg.fromY),
    TVisualGearType.vgtLineTrail,
  )
  if (vg === null) return
  vg.X = seg.fromX
  vg.Y = seg.fromY
  vg.dX = seg.toX
  vg.dY = seg.toY
  vg.Tint = (0xff_ff_ff_00 | alpha) >>> 0
  const s = landState
  const edge = s.WorldEdge !== TWorldEdge.weBounce && s.WorldEdge !== TWorldEdge.weWrap
  const outX = (Math.round(seg.toX) & s.LAND_WIDTH_MASK) !== 0 && edge
  const outY = (Math.round(seg.toY) & s.LAND_HEIGHT_MASK) !== 0
  if ((outX || outY) && !CheckCoordInWater(Math.round(seg.toX), Math.round(seg.toY))) {
    // reached the edge of land: assume an infinite beam
    const far = Math.max(s.LAND_WIDTH, 4096)
    vg.dX += far * (vg.dX - vg.X)
    vg.dY += far * (vg.dY - vg.Y)
  }
  vg.Timer = bulletTrailLifetime
}

// uGearsHandlersMess.pas CheckBulletDrowningHelp: a bullet bounced off the sea edge starts a new trail leg
function CheckBulletDrowningHelp(Bullet: TGear): void {
  const { dX, dY } = Bullet
  CheckGearDrowning(Bullet)
  if (hwEq(dX, Bullet.dX) && hwEq(dY, Bullet.dY)) return
  spawnBulletTrail(Bullet, Bullet.X, Bullet.Y, Bullet.FlightTime === 0)
  Bullet.Elasticity = Bullet.X
  Bullet.Friction = Bullet.Y
  Bullet.PortalCounter++
  Bullet.FlightTime = 1
}

// uGearsHandlersMess.pas LineShoveHelp: damage everything along the segment, dig the tunnel
function LineShoveHelp(
  Gear: TGear,
  seg: { oX: hwFloat; oY: hwFloat; tX: hwFloat; tY: hwFloat },
  dir: { dX: hwFloat; dY: hwFloat },
  count: number,
): void {
  if (hwGt(hwAdd(hwSqr(hwSub(seg.tX, seg.oX)), hwSqr(hwSub(seg.tY, seg.oY))), _0_25)) {
    const dmg =
      Gear.AmmoType === TAmmoType.amDEagle
        ? Gear.Boom
        : Math.trunc((Gear.Timer * Gear.Boom) / 100_000)
    AmmoShoveLine(Gear, dmg, 20, seg)
  }
  if (Gear.Damage > 0) {
    for (const rect of DrawTunnel(seg.oX, seg.oY, dir.dX, dir.dY, count, 1)) {
      emit({ type: "landChanged", rect })
    }
    Gear.Health -= Gear.Damage
    Gear.Damage = 0
  }
}

// locals of doStepBulletWork
interface Bullet {
  i: number
  iInit: number
  oX: hwFloat
  oY: hwFloat
  isDigging: boolean
  isDead: boolean
}

// close the current line segment: shove, trail, restart the segment at the bullet
function bulletSegment(
  Gear: TGear,
  b: Bullet,
  end: { tX: hwFloat; tY: hwFloat; tDx: hwFloat; tDy: hwFloat },
): void {
  LineShoveHelp(
    Gear,
    { oX: b.oX, oY: b.oY, tX: end.tX, tY: end.tY },
    { dX: end.tDx, dY: end.tDy },
    b.iInit + 2 - b.i,
  )
  spawnBulletTrail(Gear, end.tX, end.tY, Gear.FlightTime === 0)
  Gear.FlightTime = 1
  b.iInit = b.i
  b.oX = Gear.X
  b.oY = Gear.Y
}

// a bullet crossed a world edge (portal counter bookkeeping)
function bulletWrapped(
  Gear: TGear,
  b: Bullet,
  end: { tX: hwFloat; tY: hwFloat; tDx: hwFloat; tDy: hwFloat },
): void {
  bulletSegment(Gear, b, end)
  Gear.PortalCounter++
  Gear.Elasticity = Gear.X
  Gear.Friction = Gear.Y
  spawnBulletTrail(Gear, Gear.X, Gear.Y, false)
  // bullets can now hurt the hog that fired them
  if (landState.WorldEdge !== TWorldEdge.weSea) Gear.Data = null
}

// one pixel step of doStepBulletWork; true = stop (interrupted before land)
function bulletStep(Gear: TGear, b: Bullet): boolean {
  Gear.X = hwAdd(Gear.X, Gear.dX)
  Gear.Y = hwAdd(Gear.Y, Gear.dY)
  const end = { tX: Gear.X, tY: Gear.Y, tDx: Gear.dX, tDy: Gear.dY }
  if (Gear.PortalCounter < 30 && WorldWrap(Gear)) bulletWrapped(Gear, b, end)
  const s = landState
  const x = hwRound(Gear.X)
  const y = hwRound(Gear.Y)
  if ((y & s.LAND_HEIGHT_MASK) === 0 && (x & s.LAND_WIDTH_MASK) === 0) {
    const flags = s.Land[y * s.LAND_WIDTH + x] as number
    if (flags !== 0) Gear.Damage++
    b.isDigging = (flags & lfLandMask) !== 0
  }
  // interrupt before a collision with land to give portals a chance to catch the bullet
  if (b.isDigging && Gear.Tag === 0) {
    Gear.Tag = 1
    Gear.Damage--
    Gear.X = hwSub(Gear.X, Gear.dX)
    Gear.Y = hwSub(Gear.Y, Gear.dY)
    CheckBulletDrowningHelp(Gear)
    return true
  }
  if (!b.isDigging) Gear.Tag = 0
  // shove static gears to remove the mask and stop damaging the bullet
  if (!b.isDigging && Gear.Damage > 5) bulletSegment(Gear, b, end)
  CheckBulletDrowningHelp(Gear)
  b.isDead = Gear.Damage >= Gear.Health || (Gear.State & gstDrowning) !== 0
  return false
}

// the bullet stopped: sniper laser, artillery effect, trail, idle
function bulletFinished(Gear: TGear): void {
  if (Gear.Kind === TGearType.gtSniperRifleShot) vars.cLaserSightingSniper = false
  const hh = vars.CurrentHedgehog as THedgehog
  if (
    ammoz(Gear.AmmoType).Ammo.NumPerTurn <= hh.MultiShootAttacks &&
    hh.Effects[THogEffect.heArtillery] === 2
  ) {
    hh.Effects[THogEffect.heArtillery] = 0
  }
  // shortcut: vgtBulletHit spark and CreateBubblesForBullet are visual only, add with the visual gear set
  spawnBulletTrail(Gear, Gear.X, Gear.Y, Gear.FlightTime === 0)
  Gear.FlightTime = 1
  Gear.doStep = doStepShotIdle
}

// uGearsHandlersMess.pas doStepBulletWork (gtDEagleShot / gtSniperRifleShot; minigun bullets follow with the minigun)
export function doStepBulletWork(Gear: TGear): void {
  vars.AllInactive = false
  Gear.Timer++
  const b: Bullet = { i: 100, iInit: 100, oX: Gear.X, oY: Gear.Y, isDigging: false, isDead: false }
  do {
    if (bulletStep(Gear, b)) break
    b.i--
  } while (b.i !== 0 && !b.isDead)
  LineShoveHelp(Gear, { oX: b.oX, oY: b.oY, tX: Gear.X, tY: Gear.Y }, Gear, b.iInit + 2 - b.i)
  const s = landState
  if (
    b.isDead ||
    (hwRound(Gear.X) & s.LAND_WIDTH_MASK) !== 0 ||
    (hwRound(Gear.Y) & s.LAND_HEIGHT_MASK) !== 0
  )
    bulletFinished(Gear)
}

// uGearsHandlersMess.pas doStepDEagleShot
export function doStepDEagleShot(Gear: TGear): void {
  Gear.Data = Gear.Hedgehog?.Gear ?? null // remember who fired this
  PlaySound(TSound.sndGun)
  ClearHitOrder()
  // 2 initial steps avoid AmmoShove radius problems and odd angles
  Gear.X = hwAdd(Gear.X, hwMulI(Gear.dX, 2))
  Gear.Y = hwAdd(Gear.Y, hwMulI(Gear.dY, 2))
  Gear.FlightTime = 0
  Gear.doStep = doStepBulletWork
}

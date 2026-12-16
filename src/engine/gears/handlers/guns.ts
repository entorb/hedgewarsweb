// Port of uGearsHandlersMess.pas: hitscan guns (shotgun; deagle, sniper follow).
import {
  CheckAllGearsLineCollision,
  CheckCoordInWater,
  ClearHitOrder,
  ClearHitOrderLeq,
  DeleteCI,
} from "../../collisions.ts"
import {
  cMaxAngle,
  cShotgunRadius,
  EXPLDoNotTouchAny,
  EXPLDoNotTouchHH,
  EXPLNoDamage,
  EXPLNoGfx,
  gfSolidLand,
  gmAttack,
  gmDown,
  gmUp,
  gstAnimation,
  gstCollision,
  gstDrowning,
  gstHHDriven,
  gstMoving,
  gstNotKickable,
  gsttmpFlag,
  gstWinner,
  lfLandMask,
  lfNotCurHogCrate,
} from "../../consts.ts"
import { emit, PlaySound, StopSound, visualRandom } from "../../events.ts"
import {
  AngleCos,
  AngleSin,
  Distance,
  hw,
  hwAbs,
  hwAdd,
  hwDiv,
  hwDivI,
  hwEq,
  type hwFloat,
  hwFloat2Float,
  hwGt,
  hwMul,
  hwMulI,
  hwNeg,
  hwRound,
  hwSign,
  hwSqr,
  hwSub,
  int2hwFloat,
  isZero,
  SignAs,
} from "../../fixed.ts"
import { _0, _0_1, _0_2, _0_5, _0_8, _0_01, _0_25, _1, _128, cHHKick } from "../../fixedConsts.ts"
import { DrawExplosion, DrawTunnel } from "../../land/graphics.ts"
import { landState } from "../../land/land.ts"
import { themeState } from "../../land/theme.ts"
import { GetRandom, GetRandomf, rndSign } from "../../random.ts"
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
import { AfterAttack, HedgehogChAngle } from "../hedgehog.ts"
import { AddGear, DeleteGear } from "../list.ts"
import {
  AmmoShove,
  AmmoShoveLine,
  ApplyDamage,
  CheckCollision,
  CheckGearDrowning,
  DxDy2Angle,
  doMakeExplosion,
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
const shotgunTargets = new Set<TGearType>([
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

// one 100-step march iteration of doStepShotgunShot: "exit" = stop the handler, "break" = leave the loop
function shotgunMarch(Gear: TGear, o: Pt): "exit" | "break" | null {
  if (Gear.Tag === 0) {
    Gear.X = hwAdd(Gear.X, Gear.dX)
    Gear.Y = hwAdd(Gear.Y, Gear.dY)
  }
  const tmpX = Gear.X
  const tmpY = Gear.Y
  if (Gear.PortalCounter < 30 && WorldWrap(Gear)) {
    Gear.PortalCounter++
    if (ShotgunLineHitHelp(Gear, o, { X: tmpX, Y: tmpY })) return "exit"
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
    return "exit"
  }
  Gear.Tag = 0
  CheckGearDrowning(Gear)
  if ((Gear.State & gstDrowning) !== 0) {
    Gear.doStep = doStepShotIdle
    return "break"
  }
  return null
}

// uGearsHandlersMess.pas:1228 (first the fire delay, then 100 pixel steps per tick)
export function doStepShotgunShot(Gear: TGear): void {
  vars.AllInactive = false
  if ((Gear.State & gstAnimation) === 0) {
    Gear.Timer--
    if (Gear.Timer === 0) {
      PlaySound(TSound.sndShotgunFire)
      CreateShellForGear(Gear, 0)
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
    const r = shotgunMarch(Gear, o)
    if (r === "exit") return
    // drowning: Pascal breaks and still checks the last segment below
    if (r === "break") break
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
export function spawnBulletTrail(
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
    const fixedDmg = Gear.AmmoType === TAmmoType.amDEagle || Gear.AmmoType === TAmmoType.amMinigun
    const dmg = fixedDmg ? Gear.Boom : Math.trunc((Gear.Timer * Gear.Boom) / 100_000)
    AmmoShoveLine(Gear, dmg, Gear.AmmoType === TAmmoType.amMinigun ? 10 : 20, seg)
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
  if (!b.isDigging && Gear.Damage > 5 && Gear.Kind !== TGearType.gtMinigunBullet) {
    bulletSegment(Gear, b, end)
  }
  CheckBulletDrowningHelp(Gear)
  const drowning = (Gear.State & gstDrowning) !== 0
  b.isDead =
    Gear.Kind === TGearType.gtMinigunBullet
      ? b.isDigging || drowning
      : Gear.Damage >= Gear.Health || drowning
  return false
}

// uGearsHandlersMess.pas:1189 ejected casing, flung backwards
function CreateShellForGear(Gear: TGear, startFrame: number): void {
  const shell = AddVisualGear(hwRound(Gear.X), hwRound(Gear.Y), TVisualGearType.vgtShell)
  if (!shell) return
  shell.dX = -hwFloat2Float(Gear.dX) / 4
  shell.dY = -Math.abs(hwFloat2Float(Gear.dY)) / 4
  shell.Frame = startFrame
}

// uGearsHandlersMess.pas:1436 underwater bullets leave a bubble trail and die
function CreateBubblesForBullet(Gear: TGear): void {
  if ((Gear.State & gstDrowning) === 0 || Gear.Health <= 0) return
  const opacity = vars.SuddenDeathDmg ? themeState.SDWaterOpacity : themeState.WaterOpacity
  if (opacity < 0xff) {
    let iInit = 0
    if (Gear.Kind === TGearType.gtMinigunBullet) iInit = Gear.Health * 100
    else if (Gear.Kind === TGearType.gtDEagleShot || Gear.Kind === TGearType.gtSniperRifleShot)
      iInit = Gear.Health * 4
    for (let i = iInit; i >= 0; i--) {
      if (visualRandom(6) === 0)
        AddVisualGear(hwRound(Gear.X), hwRound(Gear.Y), TVisualGearType.vgtBubble)
      Gear.X = hwAdd(Gear.X, Gear.dX)
      Gear.Y = hwAdd(Gear.Y, Gear.dY)
    }
  }
  Gear.Health = 0
}

// uGearsHandlersMess.pas:1560 bullet hit spark where the bullet ended in the land
function bulletHitGfx(Gear: TGear): void {
  const mini = Gear.Kind === TGearType.gtMinigunBullet
  const vg = mini
    ? AddVisualGear(
        hwRound(hwAdd(Gear.X, hwMulI(Gear.dX, 5))),
        hwRound(hwAdd(Gear.Y, hwMulI(Gear.dY, 5))),
        TVisualGearType.vgtBulletHit,
      )
    : AddVisualGear(hwRound(Gear.X), hwRound(Gear.Y), TVisualGearType.vgtBulletHit)
  if (vg) vg.Angle = DxDy2Angle(hwNeg(Gear.dX), Gear.dY)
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
  const x = hwRound(Gear.X)
  const y = hwRound(Gear.Y)
  const s = landState
  const inLand = (x & s.LAND_WIDTH_MASK) === 0 && (y & s.LAND_HEIGHT_MASK) === 0
  if (Gear.Kind === TGearType.gtMinigunBullet && inLand && (Gear.State & gstDrowning) === 0) {
    doMakeExplosion(x, y, 5, Gear.Hedgehog, EXPLNoDamage | EXPLDoNotTouchHH)
  }
  if (inLand && (Gear.State & gstDrowning) === 0) bulletHitGfx(Gear)
  spawnBulletTrail(Gear, Gear.X, Gear.Y, Gear.FlightTime === 0)
  Gear.FlightTime = 1
  if (Gear.Kind === TGearType.gtMinigunBullet) {
    ClearHitOrderLeq(Gear.Tag)
    minigunSeaEdge(Gear, x)
  }
  Gear.doStep = doStepShotIdle
}

// a minigun bullet leaving the top of a sea-edge world continues down to the water at the side
function minigunSeaEdge(Gear: TGear, x: number): void {
  const s = landState
  if (
    s.WorldEdge !== TWorldEdge.weSea ||
    !Gear.Y.isNegative ||
    !Gear.dY.isNegative ||
    Gear.Health <= 0 ||
    isZero(Gear.dX)
  ) {
    return
  }
  let dist: number
  if (Gear.dX.isNegative) {
    Gear.X = int2hwFloat(-1)
    dist = x - s.leftX
  } else {
    Gear.X = int2hwFloat(s.LAND_WIDTH)
    dist = s.rightX - x - 1
  }
  Gear.Y = hwAdd(Gear.Y, hwMul(Gear.dY, hwAbs(hwDiv(int2hwFloat(dist), Gear.dX))))
  CheckGearDrowning(Gear)
  CreateBubblesForBullet(Gear)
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
  CreateBubblesForBullet(Gear)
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

// uGearsHandlersMess.pas doStepSniperRifleShot
export function doStepSniperRifleShot(Gear: TGear): void {
  const hh = Gear.Hedgehog as THedgehog
  const HHGear = hh.Gear
  if (hh.Effects[THogEffect.heArtillery] !== 1) hh.Effects[THogEffect.heArtillery] = 2
  if (HHGear === null) {
    DeleteGear(Gear)
    return
  }
  Gear.Data = HHGear // remember who fired this
  HHGear.State |= gstNotKickable
  HedgehogChAngle(HHGear)
  if (!vars.cLaserSightingSniper) {
    // turn the laser sight on and give it a chance to aim
    vars.cLaserSightingSniper = true
    HHGear.Message = 0
    if (HHGear.Angle >= 32) HHGear.Angle -= 32
  }
  if ((HHGear.Message & gmAttack) !== 0) {
    CreateShellForGear(Gear, 1)
    Gear.State |= gstAnimation
    Gear.dX = hwMul(SignAs(AngleSin(HHGear.Angle), HHGear.dX), _0_5)
    Gear.dY = hwMul(hwNeg(AngleCos(HHGear.Angle)), _0_5)
    PlaySound(TSound.sndGun)
    ClearHitOrder()
    // 2 initial steps avoid AmmoShove radius problems and odd angles
    Gear.X = hwAdd(Gear.X, hwMulI(Gear.dX, 2))
    Gear.Y = hwAdd(Gear.Y, hwMulI(Gear.dY, 2))
    Gear.FlightTime = 0
    Gear.doStep = doStepBulletWork
  } else if (vars.GameTicks % 32 === 0) {
    if (vars.GameTicks % 4096 < 2048) {
      if (HHGear.Angle + 1 <= cMaxAngle) HHGear.Angle++
    } else if (HHGear.Angle >= 1) {
      HHGear.Angle--
    }
  }
  if (vars.TurnTimeLeft === 0) {
    HHGear.State &= ~gstNotKickable
    DeleteGear(Gear)
    AfterAttack()
  }
}

// uGearsHandlersMess.pas doStepMinigunBullet
export function doStepMinigunBullet(Gear: TGear): void {
  // remember who fired this
  Gear.Data = Gear.Hedgehog?.Gear ?? null
  Gear.X = hwAdd(Gear.X, hwMulI(Gear.dX, 2))
  Gear.Y = hwAdd(Gear.Y, hwMulI(Gear.dY, 2))
  Gear.FlightTime = 0
  Gear.doStep = doStepBulletWork
}

// uGearsHandlersMess.pas doStepMinigun: spin-up before shooting
export function doStepMinigun(Gear: TGear): void {
  Gear.Timer--
  if (Gear.Timer % 100 === 0) Gear.Tag = (Gear.Tag + 1) & 1
  if (Gear.Timer === 0) {
    Gear.Tag = 2
    const HHGear = (Gear.Hedgehog as THedgehog).Gear as TGear
    HHGear.Message &= ~(gmUp | gmDown)
    HHGear.State |= gstNotKickable
    Gear.Timer = Gear.Karma
    Gear.WDTimer = 0 // order of the next bullet
    ClearHitOrder()
    Gear.doStep = doStepMinigunWork
  }
}

// uGearsHandlersMess.pas doStepMinigunWork: one bullet every 50 ms
function doStepMinigunWork(Gear: TGear): void {
  vars.AllInactive = false
  const HHGear = (Gear.Hedgehog as THedgehog).Gear
  if (HHGear === null) {
    ClearHitOrder()
    DeleteGear(Gear)
    return
  }
  HedgehogChAngle(HHGear)
  Gear.Timer--
  if (Gear.Timer % 50 === 0) {
    Gear.Tag = ((Gear.Tag - 1) & 1) + 2
    // GetLaunchX/Y are 0 in Pascal (code disabled)
    const rx = rndSign(hwMul(GetRandomf(), _0_2))
    const ry = rndSign(hwMul(GetRandomf(), _0_2))
    const bullet = AddGear(
      hwRound(Gear.X),
      hwRound(Gear.Y),
      TGearType.gtMinigunBullet,
      0,
      hwAdd(hwMul(SignAs(AngleSin(HHGear.Angle), HHGear.dX), _0_8), rx),
      hwAdd(hwMul(hwNeg(AngleCos(HHGear.Angle)), _0_8), ry),
      0,
    )
    bullet.CollisionMask = lfNotCurHogCrate
    bullet.WDTimer = Gear.WDTimer
    Gear.WDTimer++
    CreateShellForGear(Gear, Gear.Tag & 1)
  }
  if (Gear.Timer === 0 || (HHGear.State & gstHHDriven) === 0) {
    if ((HHGear.State & gstHHDriven) === 0) StopSound(TSound.sndMinigun)
    HHGear.State &= ~gstNotKickable
    ClearHitOrder()
    DeleteGear(Gear)
    AfterAttack()
  }
}

// ---- Sine gun ----

// uGearsHandlersMess.pas doStepSineGunShot: recoil on the shooter, then fly
export function doStepSineGunShot(Gear: TGear): void {
  PlaySound(TSound.sndSineGun)
  const HHGear = Gear.Hedgehog?.Gear
  if (HHGear) {
    // push the shooting hedgehog back
    Gear.dX = hwNeg(Gear.dX)
    Gear.dY = hwNeg(Gear.dY)
    HHGear.dX = Gear.dX
    HHGear.dY = Gear.dY
    AmmoShove(Gear, 0, 79)
    Gear.dX = hwNeg(Gear.dX)
    Gear.dY = hwNeg(Gear.dY)
  }
  Gear.doStep = doStepSineGunShotWork
}

// locals of doStepSineGunShotWork: lx/ly = the straight line, ld = its step, sd = sine axis weights
interface Sine {
  lX: hwFloat
  lY: hwFloat
  ldX: hwFloat
  ldY: hwFloat
  sdX: hwFloat
  sdY: hwFloat
  t: number
  initHealth: number
  justCollided: boolean
  justBounced: boolean
}

function sineInit(Gear: TGear): Sine {
  let ldX = Gear.dX
  let ldY = Gear.dY
  const k = hwDiv(_0_5, Distance(ldX, ldY))
  ldX = hwMul(ldX, k)
  ldY = hwMul(ldY, k)
  const sum = hwAdd(hwAbs(ldX), hwAbs(ldY))
  const sdX = hwSub(_1, hwAbs(hwDiv(ldX, sum)))
  let sdY = hwSub(_1, hwAbs(hwDiv(ldY, sum)))
  if (ldX.isNegative === ldY.isNegative) sdY = hwNeg(sdY)
  // initial angle depends on current GameTicks
  const t = GetRandom(4096)
  return {
    lX: Gear.X,
    lY: Gear.Y,
    ldX,
    ldY,
    sdX,
    sdY,
    t,
    initHealth: Gear.Health,
    justCollided: false,
    justBounced: false,
  }
}

// move the gear to the next point on the sine; returns the rounded old position and the new one
function sineMove(
  Gear: TGear,
  S: Sine,
): { rX: number; rY: number; x: number; y: number; oX: hwFloat; oY: hwFloat } {
  S.lX = hwAdd(S.lX, S.ldX)
  S.lY = hwAdd(S.lY, S.ldY)
  const oX = Gear.X
  const oY = Gear.Y
  const tmp = S.t % 4096
  const amp = hwMul(_128, hwSub(_1, hwSqr(hwDivI(int2hwFloat(Gear.Health), S.initHealth))))
  const raw = hwMul(amp, AngleSin(tmp % 2048))
  const sine = hw(tmp < 2048, raw.Round, raw.Frac)
  Gear.X = hwAdd(S.lX, hwMul(sine, S.sdX))
  Gear.Y = hwAdd(S.lY, hwMul(sine, S.sdY))
  Gear.dX = hwSub(Gear.X, oX)
  Gear.dY = hwSub(Gear.Y, oY)
  return { rX: hwRound(oX), rY: hwRound(oY), x: hwRound(Gear.X), y: hwRound(Gear.Y), oX, oY }
}

// shift the rounded positions back into the play area of a wrapping world
function sineWrap(p: { rX: number; x: number }): void {
  const { rightX, leftX, playWidth } = landState
  if (p.x > rightX) {
    do {
      p.x -= playWidth
      p.rX -= playWidth
    } while (p.x > rightX)
  } else if (p.x < leftX) {
    do {
      p.x += playWidth
      p.rX += playWidth
    } while (p.x < leftX)
  }
}

// bouncing world: reflect at the border; true = this step is dropped (Pascal `continue`)
function sineBounce(Gear: TGear, S: Sine, o: { oX: hwFloat; oY: hwFloat; x: number }): boolean {
  const { rightX, leftX } = landState
  if (!S.justBounced && (o.x > rightX || o.x < leftX)) {
    S.lX = hwAdd(hwSub(S.lX, S.ldX), hwMulI(hwSub(o.oX, S.lX), 2))
    S.lY = hwSub(S.lY, S.ldY)
    Gear.X = o.oX
    Gear.Y = o.oY
    S.ldX = hwNeg(S.ldX)
    S.sdX = hwNeg(S.sdX)
    S.justBounced = true
    return true
  }
  S.justBounced = false
  return false
}

// fire at the end of a bullet that hit solid land
function sineFlames(Gear: TGear, p: { rX: number; rY: number }): void {
  const tmp = GetRandom(256)
  let { rX, rY } = p
  for (let t = 0; t <= 3; t++) {
    if (!isZero(Gear.dX)) rX -= hwSign(Gear.dX)
    if (!isZero(Gear.dY)) rY -= hwSign(Gear.dY)
    const lX = hwMul(hwMul(AngleCos(tmp + t * 512), _0_25), hwAdd(GetRandomf(), _1))
    const lY = hwMul(hwMul(AngleSin(tmp + t * 512), _0_25), hwAdd(GetRandomf(), _1))
    AddGear(rX, rY, TGearType.gtFlame, 0, lX, lY, 0)
    AddGear(rX, rY, TGearType.gtFlame, 0, lX, hwNeg(lY), 0)
  }
}

// the bullet touched land: add damage (3 per contact, all at once on solid land/repeat contact)
function sineLandContact(Gear: TGear, S: Sine, p: { x: number; y: number }): void {
  const s = landState
  const inLand = (p.y & s.LAND_HEIGHT_MASK) === 0 && (p.x & s.LAND_WIDTH_MASK) === 0
  if (!inLand || (s.Land[p.y * s.LAND_WIDTH + p.x] as number) === 0) {
    S.justCollided = false
  } else if (
    (s.GameFlags & gfSolidLand) !== 0 &&
    (s.Land[p.y * s.LAND_WIDTH + p.x] as number) > 255
  ) {
    Gear.Damage = S.initHealth
  } else if (S.justCollided) {
    Gear.Damage = S.initHealth
  } else {
    Gear.Damage += 3
    S.justCollided = true
  }
}

// kick nearby hogs, dig the tunnel, add some fire
function sineDamage(
  Gear: TGear,
  S: Sine,
  p: { rX: number; rY: number; x: number; y: number },
): void {
  if ((landState.GameFlags & gfSolidLand) === 0) {
    doMakeExplosion(
      p.rX,
      p.rY,
      Gear.Radius,
      Gear.Hedgehog,
      EXPLNoDamage | EXPLDoNotTouchAny | EXPLNoGfx,
    )
  }
  AmmoShove(Gear, Gear.Boom, 50)
  Gear.Health -= Gear.Damage
  if (Gear.Damage >= S.initHealth) {
    sineFlames(Gear, p)
  } else if (GetRandom(6) === 0) {
    // some fire in the tunnel
    const tmp = GetRandom(2 * Gear.Radius)
    AddGear(
      p.x - Gear.Radius + tmp,
      p.y - GetRandom(Gear.Radius + 1),
      TGearType.gtFlame,
      gsttmpFlag,
      _0,
      _0,
      0,
    )
  }
}

// shrink the bullet towards the end of its life (Radius 5+: at 1/3 health, 4: 1/4, 3: 1/5, 2: 1/6)
function sineShrink(Gear: TGear, initHealth: number): void {
  if (Gear.Radius <= 1) return
  const div = Gear.Radius > 4 ? 3 : 8 - Gear.Radius
  if (Gear.Health <= Math.trunc(initHealth / div)) Gear.Radius--
}

// the bullet moved: borders stop it, water slows it, land hurts it
function sineImpact(
  Gear: TGear,
  S: Sine,
  p: { rX: number; rY: number; x: number; y: number },
): void {
  const s = landState
  if (s.hasBorder && ((p.x & s.LAND_WIDTH_MASK) !== 0 || (p.y & s.LAND_HEIGHT_MASK) !== 0)) {
    // borders on: stop outside the land array
    Gear.Damage = 0
    Gear.Health = 0
    return
  }
  if (CheckCoordInWater(p.rX, p.rY) && CheckCoordInWater(p.x, p.y)) {
    Gear.Health -= 5
    return
  }
  sineLandContact(Gear, S, p)
  if (Gear.Damage > 0) sineDamage(Gear, S, p)
  Gear.Damage = 0
  if (visualRandom(100) === 0) AddVisualGear(p.x, p.y, TVisualGearType.vgtSmokeTrace)
}

// uGearsHandlersMess.pas doStepSineGunShotWork: the whole flight in one tick
function doStepSineGunShotWork(Gear: TGear): void {
  vars.AllInactive = false
  const S = sineInit(Gear)
  do {
    const p = sineMove(Gear, S)
    const edge = landState.WorldEdge
    if (edge === TWorldEdge.weWrap) {
      sineWrap(p)
    } else if (edge === TWorldEdge.weBounce && sineBounce(Gear, S, p)) {
      continue
    }
    S.t += Math.trunc(Gear.Health / 313)
    sineImpact(Gear, S, p)
    Gear.Health--
    sineShrink(Gear, S.initHealth)
  } while (Gear.Health > 0)
  DeleteGear(Gear)
  AfterAttack()
}

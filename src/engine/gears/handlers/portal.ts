// Portal gun: uGearsHandlersMess.pas doStepPortalShot, doStepMovingPortal, doStepPortal.
import { GetCurAmmoEntry } from "../../ammos.ts"
import {
  CalcSlopeTangent,
  CheckCoordInWater,
  DeleteCI,
  RefillProximityCache,
  TestCollisionX,
  TestCollisionXwithXYShift,
  TestCollisionY,
  TestCollisionYwithXYShift,
} from "../../collisions.ts"
import {
  cMaxAngle,
  gmAllStoppable,
  gmSwitch,
  gstCollision,
  gstHHDriven,
  gstHHHJump,
  gstInvisible,
  gstMoving,
  lfAllObjMask,
  lfBouncy,
} from "../../consts.ts"
import { PlaySound } from "../../events.ts"
import {
  Distance,
  DistanceI,
  hw,
  hwAbs,
  hwAdd,
  hwDiv,
  hwDivI,
  hwEq,
  type hwFloat,
  hwFloat2Float,
  hwGt,
  hwLt,
  hwMul,
  hwMulI,
  hwNeg,
  hwRound,
  hwSign,
  hwSub,
  int2hwFloat,
  isZero,
  SignAs,
  vector2Angle,
} from "../../fixed.ts"
import { _0, _0_7, _0_08, _1, _1_5, _2, _3, _12 } from "../../fixedConsts.ts"
import { landState } from "../../land/land.ts"
import { TAmmoType, TGearType, THogEffect, TSound, TVisualGearType } from "../../types.ts"
import { vars } from "../../variables.ts"
import { AddVisualGear } from "../../visual/visualGears.ts"
import type { TGear } from "../gear.ts"
import { DeleteGear } from "../list.ts"
import { DxDy2Angle, WorldWrap } from "../utils.ts"
import { spawnBulletTrail } from "./guns.ts"

const noPortKinds = new Set<TGearType>([
  TGearType.gtPortal,
  TGearType.gtRope,
  TGearType.gtAirAttack,
  TGearType.gtIceGun,
])
const bulletKinds = new Set<TGearType>([
  TGearType.gtShotgunShot,
  TGearType.gtDEagleShot,
  TGearType.gtSniperRifleShot,
  TGearType.gtSineGunShot,
  TGearType.gtMinigunBullet,
])
const trailKinds = new Set<TGearType>([
  TGearType.gtDEagleShot,
  TGearType.gtSniperRifleShot,
  TGearType.gtMinigunBullet,
])
const noJiggleKinds = new Set<TGearType>([
  TGearType.gtPortal,
  TGearType.gtAirAttack,
  TGearType.gtKnife,
  TGearType.gtSMine,
])

// QWordValue (magnitude) as a number, exact below 2^53
const qw = (a: hwFloat): number => a.Round * 2 ** 32 + a.Frac

// uUtils.pas DxDy2AttackAngle (visual angle only)
const DxDy2AttackAngle = (dY: hwFloat, dX: hwFloat): number =>
  Math.trunc((Math.atan2(hwFloat2Float(dY), hwFloat2Float(dX)) * cMaxAngle) / Math.PI)

// uGearsHandlersMess.pas:4942
function doPortalColorSwitch(): void {
  const hh = vars.CurrentHedgehog
  const g = hh?.Gear
  if (!(hh && g) || (g.State & gstHHDriven) === 0 || (g.Message & gmSwitch) === 0) return
  if (hh.CurAmmoType !== TAmmoType.amPortalGun) return
  PlaySound(TSound.sndPortalSwitch)
  g.Message &= ~gmSwitch
  const w = GetCurAmmoEntry(hh)
  w.Pos = w.Pos === 0 ? 1 : 0
}

// uGearsHandlersMess.pas:5125 portal normal; the "top" depends on the hog's direction when firing
function portalNormal(p: TGear): [hwFloat, hwFloat] {
  if (p.Elasticity.isNegative) return [hwNeg(p.dY), p.dX]
  return [p.dY, hwNeg(p.dX)]
}

// uGearsHandlersMess.pas:4970 attached ground gone, timed out or not the owner's turn
function portalGone(Gear: TGear): boolean {
  const { Land, LAND_WIDTH } = landState
  const land = (Land[hwRound(Gear.Y) * LAND_WIDTH + hwRound(Gear.X)] as number | undefined) ?? 0
  return (
    land <= lfAllObjMask ||
    (land & lfBouncy) !== 0 ||
    Gear.Timer < 1 ||
    Gear.Hedgehog?.Team !== vars.CurrentHedgehog?.Team ||
    CheckCoordInWater(hwRound(Gear.X), hwRound(Gear.Y))
  )
}

// uGearsHandlersMess.pas:5038 movement direction, or towards the portal when resting
function approach(Gear: TGear, it: TGear, hasdxy: boolean): [hwFloat, hwFloat] | null {
  if (hasdxy) return [it.dX, it.dY]
  if (hwLt(Gear.Y, it.Y)) return null
  return [hwSub(Gear.X, it.X), hwSub(Gear.Y, it.Y)]
}

// uGearsHandlersMess.pas:5054 does the gear move towards the portal entrance?
function movesIn(Gear: TGear, it: TGear, [ox, oy]: [hwFloat, hwFloat], iscake: boolean): boolean {
  if (iscake) {
    return hwAdd(hwMul(hwSub(it.X, Gear.X), ox), hwMul(hwSub(it.Y, Gear.Y), oy)).isNegative
  }
  return hwAdd(hwMul(Gear.dX, ox), hwMul(Gear.dY, oy)).isNegative
}

// uGearsHandlersMess.pas:5068 front of the gear within the portal radius
function closeEnough(Gear: TGear, it: TGear, hasdxy: boolean, r: hwFloat): boolean {
  let ox = it.X
  let oy = hwAdd(it.Y, r)
  if (hasdxy) {
    const d = Distance(it.dX, it.dY)
    if (isZero(d)) return false
    const s = hwDiv(r, d)
    ox = hwAdd(it.X, hwMul(s, it.dX))
    oy = hwAdd(it.Y, hwMul(s, it.dY))
  }
  return hwRound(Distance(hwSub(Gear.X, ox), hwSub(Gear.Y, oy))) <= Gear.Radius + 1
}

// uGearsHandlersMess.pas:5007 in range and fits through
function candidate(Gear: TGear, it: TGear): boolean {
  if (noPortKinds.has(it.Kind) || it.PortalCounter > 32 || it.Radius > Gear.Radius) return false
  const r = int2hwFloat(it.Radius + Gear.Radius)
  return !(
    hwLt(it.X, hwSub(Gear.X, r)) ||
    hwGt(it.X, hwAdd(Gear.X, r)) ||
    hwLt(it.Y, hwSub(Gear.Y, r)) ||
    hwGt(it.Y, hwAdd(Gear.Y, r))
  )
}

// uGearsHandlersMess.pas:5205 not enough space on the exit side?
function exitBlocked(it: TGear): boolean {
  const resetr = it.Radius
  const ox = hw(!it.dX.isNegative, 1, 0)
  const sx = hwSign(it.dX)
  const sy = hwSign(it.dY)
  if (it.Radius > 1) it.Radius--
  let c = TestCollisionY(it, sy) !== 0 || TestCollisionX(it, sx) !== 0
  if (!c) {
    it.Radius = 1 + Math.trunc(resetr / 2)
    const rh = Math.trunc(resetr / 4)
    c =
      TestCollisionYwithXYShift(it, 0, -sy * rh, sy, false) !== 0 ||
      TestCollisionXwithXYShift(it, hwMulI(ox, rh), 0, sx, false) !== 0
  }
  it.Radius = resetr
  return c
}

// uGearsHandlersMess.pas:5093 draw the trail so far; the bullet may now hurt its shooter
function bulletEnters(it: TGear): void {
  spawnBulletTrail(it, it.X, it.Y, it.FlightTime === 0)
  it.FlightTime = 1
  it.Data = null
}

// uGearsHandlersMess.pas:5140 avoid gravity related loops of not really moving gear
const gravityLoop = (Gear: TGear, con: TGear, it: TGear): boolean =>
  Gear.dY.isNegative &&
  con.dY.isNegative &&
  qw(it.dX) + qw(it.dY) < qw(_0_08) &&
  it.PortalCounter > 0

interface Entry {
  hasdxy: boolean
  iscake: boolean
  isbullet: boolean
  r: hwFloat
  poffs: hwFloat
  noffs: hwFloat
  oy: hwFloat
}

// uGearsHandlersMess.pas:5017-5140 entry checks; null = not ported this tick
function entryOf(Gear: TGear, con: TGear, it: TGear): Entry | null {
  if (!candidate(Gear, it)) return null
  const hasdxy = !(isZero(it.dX) && isZero(it.dY)) || (it.State & gstMoving) === 0
  const o = approach(Gear, it, hasdxy)
  const iscake = it.Kind === TGearType.gtCake
  if (o === null || !movesIn(Gear, it, o, iscake)) return null
  const isbullet = bulletKinds.has(it.Kind)
  const r = int2hwFloat(it.Radius)
  if (!(isbullet || iscake || closeEnough(Gear, it, hasdxy, r))) return null
  if (trailKinds.has(it.Kind)) bulletEnters(it)
  return offsetsOf(Gear, con, it, { hasdxy, iscake, isbullet, r })
}

// uGearsHandlersMess.pas:5100 gear offset along the portal vector and its normal
function offsetsOf(
  Gear: TGear,
  con: TGear,
  it: TGear,
  k: Pick<Entry, "hasdxy" | "iscake" | "isbullet" | "r">,
): Entry | null {
  const { iscake, isbullet } = k
  const ox = hwSub(it.X, Gear.X)
  const oy = hwSub(it.Y, Gear.Y)
  const poffs = hwAdd(hwMul(Gear.dX, ox), hwMul(Gear.dY, oy))
  if (!isbullet && poffs.isNegative) return null
  if (isbullet && !hwLt(hwAbs(poffs), _3)) return null
  const [nx, ny] = portalNormal(Gear)
  const noffs = hwAdd(hwMul(nx, ox), hwMul(ny, oy))
  if (isbullet && noffs.Round >= Gear.Radius) return null
  const loop = !(iscake || isbullet) && gravityLoop(Gear, con, it)
  return loop ? null : { ...k, poffs, noffs, oy }
}

// uGearsHandlersMess.pas:5148-5197 new speed and position at the exit portal
function moveToExit(Gear: TGear, con: TGear, it: TGear, e: Entry): void {
  const [nx, ny] = portalNormal(Gear)
  let pspeed = hwAbs(hwMul(vars.cGravity, e.oy))
  let nspeed = _0
  if (e.hasdxy) {
    pspeed = hwAdd(hwMul(Gear.dX, it.dX), hwMul(Gear.dY, it.dY))
    nspeed = hwAdd(hwMul(nx, it.dX), hwMul(ny, it.dY))
  }
  const [cnx, cny] = portalNormal(con)
  it.dX = hwAdd(hwMul(hwNeg(pspeed), con.dX), hwMul(nspeed, cnx))
  it.dY = hwAdd(hwMul(hwNeg(pspeed), con.dY), hwMul(nspeed, cny))
  const ox = e.iscake ? hwSub(e.r, _0_7) : hwMul(e.r, _1_5)
  let noffs = e.noffs
  // s = ox / poffs is only used here: a pellet at the entrance center (poffs 0) never divides
  if (!isZero(nspeed) && hwGt(pspeed, _0)) {
    const s = hwDiv(ox, e.poffs)
    noffs = hwMul(hwMul(noffs, s), hwDiv(nspeed, pspeed))
  }
  if (!e.isbullet) {
    const d = hwSub(hwAdd(hwAbs(noffs), e.r), int2hwFloat(Gear.Radius))
    if (hwGt(d, _0)) noffs = hwSub(noffs, SignAs(d, noffs))
  }
  it.X = hwAdd(hwAdd(con.X, hwMul(ox, con.dX)), hwMul(noffs, cnx))
  it.Y = hwAdd(hwAdd(con.Y, hwMul(ox, con.dY)), hwMul(noffs, cny))
  if (!(e.hasdxy || con.dY.isNegative)) {
    it.dY = hwAdd(it.dY, hwAbs(hwMul(vars.cGravity, hwSub(it.Y, con.Y))))
  }
}

// uGearsHandlersMess.pas:5265 angles of planes/kamikaze hogs, rope reset, camera
function afterPort(it: TGear, e: Entry): void {
  const cag = vars.CurAmmoGear
  if (it.Kind === TGearType.gtRCPlane) {
    it.Angle = 1024 + (vector2Angle(it.dX, it.dY) % 4096)
  } else if (cag?.Kind === TGearType.gtKamikaze && cag.Hedgehog === it.Hedgehog) {
    it.Angle = 2048 - DxDy2AttackAngle(it.dX, it.dY)
    if (it.dX.isNegative) it.Angle = 4096 - it.Angle
  }
  const hg = vars.CurrentHedgehog?.Gear
  if (hg && it === hg && cag?.Kind === TGearType.gtRope && !hwEq(cag.Elasticity, _0)) {
    cag.PortalCounter = 1
  }
  if (!e.isbullet && (it.State & gstInvisible) === 0 && it.Kind !== TGearType.gtFlake) {
    vars.FollowGear = it
  }
  if (e.isbullet) {
    it.Elasticity = it.X
    it.Friction = it.Y
  }
}

// uGearsHandlersMess.pas:5001 one gear of the list through the portal
function portGear(Gear: TGear, con: TGear, it: TGear): void {
  const e = entryOf(Gear, con, it)
  if (e === null) return
  const [rx, ry, rdx, rdy] = [it.X, it.Y, it.dX, it.dY]
  moveToExit(Gear, con, it, e)
  if (!(e.isbullet || e.iscake) && exitBlocked(it)) {
    it.X = rx
    it.Y = ry
    it.dX = rdx
    it.dY = rdy
    return
  }
  if (it.Kind === TGearType.gtKamikaze) RefillProximityCache(it, 300)
  if (e.iscake) it.PortalCounter = 33
  else {
    it.PortalCounter++
    it.Active = true
    it.State = (it.State & ~gstHHHJump) | gstMoving
  }
  afterPort(it, e)
  if (Gear.Health > 1) Gear.Health--
}

// uGearsHandlersMess.pas:4961
export function doStepPortal(Gear: TGear): void {
  doPortalColorSwitch()
  if (portalGone(Gear)) {
    DeleteGear(Gear)
    return
  }
  if (vars.TurnTimeLeft < 1 || Gear.Health < 1) Gear.Timer--
  if (Gear.Timer < 10_000) Gear.RenderTimer = true
  const con = Gear.LinkedGear
  if (con === null || (con.Tag & 1) === 0) return
  for (let it = vars.GearsList; it !== null; it = it.NextGear) portGear(Gear, con, it)
}

// uGearsHandlersMess.pas:5301
function loadNewPortalBall(oldPortal: TGear, destroyGear: boolean): void {
  const hh = vars.CurrentHedgehog
  if (hh?.CurAmmoType === TAmmoType.amPortalGun) {
    const w = GetCurAmmoEntry(hh)
    if (!destroyGear) w.Pos = (oldPortal.Tag & 2) === 0 ? 1 : 0
    w.Timer = 0
  }
  if (destroyGear) oldPortal.Timer = 0
}

// uGearsHandlersMess.pas:5341 ball hit land: open the portal along the slope
function portalHit(Gear: TGear, x: number, y: number, land: number): void {
  Gear.State = (Gear.State | gstCollision) & ~gstMoving
  const t = (land & lfBouncy) === 0 ? CalcSlopeTangent(Gear, x, y, 255) : null
  if (t === null || hwLt(DistanceI(t[0], t[1]), _12)) {
    loadNewPortalBall(Gear, true)
    return
  }
  const [tx, ty] = t
  const s = hwDiv(_1, DistanceI(tx, ty))
  Gear.dX = hwMulI(s, ty)
  Gear.dY = hwMulI(hwNeg(s), tx)
  Gear.DirAngle = DxDy2Angle(hwNeg(Gear.dY), Gear.dX)
  if (!Gear.dX.isNegative) Gear.DirAngle = 180 - Gear.DirAngle
  const lg = Gear.LinkedGear
  if (
    lg === null ||
    hwRound(Distance(hwSub(Gear.X, lg.X), hwSub(Gear.Y, lg.Y))) >= Gear.Radius * 2
  ) {
    PlaySound(TSound.sndPortalOpen)
    loadNewPortalBall(Gear, false)
    Gear.Tag++
    Gear.doStep = doStepPortal
  } else loadNewPortalBall(Gear, true)
}

// uGearsHandlersMess.pas:5328
function doStepMovingPortalReal(Gear: TGear): void {
  WorldWrap(Gear)
  const x = hwRound(Gear.X)
  const y = hwRound(Gear.Y)
  const s = landState
  if ((y & s.LAND_HEIGHT_MASK) === 0 && (x & s.LAND_WIDTH_MASK) === 0) {
    const land = s.Land[y * s.LAND_WIDTH + x] as number
    if (land > 255) {
      portalHit(Gear, x, y, land)
      return
    }
  }
  const m = Math.max(s.LAND_WIDTH, 4096)
  if (CheckCoordInWater(x, y) || y < -m || x > 2 * m || x < -m) loadNewPortalBall(Gear, true)
}

// uGearsHandlersMess.pas:155 doStepPerPixel: step once per pixel moved
function doStepPerPixel(Gear: TGear, step: (g: TGear) => void, onlyCheckIfChanged: boolean): void {
  const { dX, dY } = Gear
  let steps = Math.max(
    Math.abs(hwRound(hwAdd(Gear.X, dX)) - hwRound(Gear.X)),
    Math.abs(hwRound(hwAdd(Gear.Y, dY)) - hwRound(Gear.Y)),
  )
  if (steps < 1) {
    if (onlyCheckIfChanged) {
      Gear.X = hwAdd(Gear.X, dX)
      Gear.Y = hwAdd(Gear.Y, dY)
      return
    }
    steps = 1
  }
  const sX = steps > 1 ? hwDivI(dX, steps) : dX
  const sY = steps > 1 ? hwDivI(dY, steps) : dY
  const caller = Gear.doStep
  for (let i = 1; i <= steps; i++) {
    Gear.X = hwAdd(Gear.X, sX)
    Gear.Y = hwAdd(Gear.Y, sY)
    step(Gear)
    if (Gear.doStep !== caller || (Gear.State & gstCollision) !== 0) break
    if ((Gear.State & gstMoving) === 0) break
  }
}

// uGearsHandlersMess.pas:5381
function doStepMovingPortal(Gear: TGear): void {
  doPortalColorSwitch()
  // uGearsRender.pas:1371 ball trail (render-side in Pascal, GameTicks stands in for RealTicks)
  if ((Gear.Tag & 1) === 0 && vars.GameTicks % 4 === 0) {
    const vg = AddVisualGear(hwRound(Gear.X), hwRound(Gear.Y), TVisualGearType.vgtDust, 1)
    if (vg) vg.Tint = Gear.Tag === 0 ? 0xfa_b0_2a_b0 : 0x36_4d_f7_b0
  }
  doStepPerPixel(Gear, doStepMovingPortalReal, true)
  if (Gear.Timer < 1 || Gear.Hedgehog?.Team !== vars.CurrentHedgehog?.Team) DeleteGear(Gear)
}

// uGearsHandlersMess.pas:5435 wake up gears so a portal opened under them takes effect
function jiggleGears(): void {
  const hh = vars.CurrentHedgehog
  for (let it = vars.GearsList; it !== null; it = it.NextGear) {
    if (noJiggleKinds.has(it.Kind)) continue
    if (it.Hedgehog === hh && (it.Message & gmAllStoppable) !== 0) continue
    it.Active = true
    if (isZero(it.dY)) it.dY = _0
    it.State |= gstMoving
    DeleteCI(it)
  }
}

// uGearsHandlersMess.pas:5410 replace the same-colored portal, link with the other one
function linkPortals(np: TGear): void {
  const hh = vars.CurrentHedgehog
  for (let it = vars.GearsList; it !== null; it = it.NextGear) {
    if (it.Kind === TGearType.gtPortal && it !== np && it.Timer > 0 && it.Hedgehog === hh) {
      if ((it.Tag & 2) === (np.Tag & 2)) it.Timer = 0
      else {
        np.LinkedGear = it
        it.LinkedGear = np
        it.Health = np.Health
      }
    }
    it.PortalCounter = 0
  }
}

// uGearsHandlersMess.pas:5390
export function doStepPortalShot(newPortal: TGear): void {
  const hh = vars.CurrentHedgehog
  const hg = hh?.Gear
  let s = Distance(newPortal.dX, newPortal.dY)
  if (hg) {
    // adds the hog speed along the shot direction to the (doubled) shot speed
    const proj = hwAdd(hwMul(newPortal.dX, hg.dX), hwMul(newPortal.dY, hg.dY))
    s = hwDiv(hwAdd(hwMul(_2, s), hwDiv(proj, s)), s)
  }
  newPortal.dX = hwMul(newPortal.dX, s)
  newPortal.dY = hwMul(newPortal.dY, s)
  newPortal.LinkedGear = null
  PlaySound(TSound.sndPortalShot)
  if (hh && hg) {
    const w = GetCurAmmoEntry(hh)
    const e = newPortal.Elasticity
    let neg = hg.dX.isNegative
    // a backjump moves against the facing direction
    if ((hg.State & gstHHHJump) !== 0 && hh.Effects[THogEffect.heArtillery] === 0) neg = !neg
    newPortal.Elasticity = hw(neg, e.Round, e.Frac)
    if (hh.CurAmmoType === TAmmoType.amPortalGun) w.Timer |= 2
    linkPortals(newPortal)
    if (newPortal.LinkedGear !== null) jiggleGears()
  }
  newPortal.State = (newPortal.State & ~gstCollision) | gstMoving
  newPortal.doStep = doStepMovingPortal
}

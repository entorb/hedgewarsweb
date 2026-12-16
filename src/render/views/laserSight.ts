import type { GameObjects, Scene } from "phaser"
import { cMaxAngle, gstHHDriven, lfAll } from "../../engine/consts.ts"
import { hwRound } from "../../engine/fixed.ts"
import type { TGear } from "../../engine/gears/gear.ts"
import { landState, pixelIndex } from "../../engine/land/land.ts"
import { vars } from "../../engine/variables.ts"

// uGearsRender.pas:518 beam from the hog along the aim angle to the first land pixel (or far past the edge)
// shortcut: world-edge wrapping (cMaxLaserSightWraps) not drawn, the beam just ends at the edge
export function laserEnd(g: TGear): { x0: number; y0: number; x1: number; y1: number } {
  const s = landState
  const a = (g.Angle * Math.PI) / cMaxAngle
  const dir = g.dX.isNegative ? -1 : 1
  const dx = dir * Math.sin(a)
  const dy = -Math.cos(a)
  const ox = hwRound(g.X)
  const oy = hwRound(g.Y)
  // start outside the hedgehog (GetLaunchX/Y are 0 in 1.0.3)
  let lx = dx * g.Radius
  let ly = dy * g.Radius
  while (Math.abs(lx * lx + ly * ly) < g.Radius * g.Radius) {
    lx += dx
    ly += dy
  }
  lx += ox
  ly += oy
  const x0 = Math.round(lx)
  const y0 = Math.round(ly)
  const inside = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < s.LAND_WIDTH && y < s.LAND_HEIGHT
  let tx = x0
  let ty = y0
  // one pixel per step so a thin wall cannot be hopped over; reach stays 2 * max(width, 4096) px
  const far = Math.max(s.LAND_WIDTH, 4096) * 2
  for (let i = 0; i < far; i++) {
    if (inside(tx, ty) && (s.Land[pixelIndex(tx, ty)] ?? 0) & lfAll) break
    if (ty < 0 && dy < 0) break
    lx += dx
    ly += dy
    tx = Math.round(lx)
    ty = Math.round(ly)
    if (!inside(tx, ty) && (tx < 0 || tx >= s.LAND_WIDTH || ty >= s.LAND_HEIGHT)) break
  }
  return { x0, y0, x1: tx, y1: ty }
}

export class LaserSight {
  private readonly gfx: GameObjects.Graphics

  constructor(scene: Scene) {
    this.gfx = scene.add.graphics().setDepth(5)
  }

  update(g: TGear | null | undefined, show: boolean): void {
    this.gfx.clear()
    if (!(show && g && (vars.cLaserSighting || vars.cLaserSightingSniper))) return
    if ((g.State & gstHHDriven) === 0) return
    const { x0, y0, x1, y1 } = laserEnd(g)
    this.gfx.lineStyle(1, 0xff_00_00, 0.75).lineBetween(x0, y0, x1, y1)
  }
}

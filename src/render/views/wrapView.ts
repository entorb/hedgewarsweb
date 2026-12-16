import type { Cameras, GameObjects, Scene } from "phaser"
import { landState } from "../../engine/land/land.ts"
import { viewOf } from "./backdrop.ts"
import type { LandView } from "./landView.ts"

type Replica = { cam: Cameras.Scene2D.Camera; dx: number }

// uWorld.pas DrawWorld (weWrap): land, gears and visual gear layers 1/2/3/6 drawn again one playWidth left/right
// (ShiftWorld) while the view crosses leftX/rightX. Land: image copies under the water; the rest: replica cameras.
// shortcut: replica gears draw over the near water waves, upgrade only if gears sinking past an edge look wrong
export class WrapView {
  private readonly replicas: Replica[]
  private readonly mask: number
  private readonly skip: Set<GameObjects.GameObject>

  private readonly scene: Scene

  constructor(scene: Scene, land: LandView, skip: GameObjects.GameObject[]) {
    this.scene = scene
    const pw = landState.playWidth
    const main = scene.cameras.main
    this.replicas = [-pw, pw].map((dx) => {
      land.replicate(dx)
      const cam = scene.cameras.add(main.x, main.y, main.width, main.height)
      cam.inputEnabled = false // pointer.worldX stays on the main camera
      return { cam, dx }
    })
    this.mask = this.replicas.reduce((m, r) => m | r.cam.id, 0)
    this.skip = new Set(skip)
  }

  // after the main camera moved this frame
  update(): void {
    const main = this.scene.cameras.main
    const v = viewOf(this.scene)
    // replicateToLeft := leftX + WorldDx > ViewLeftX, replicateToRight := rightX + WorldDx < ViewRightX
    const shown = [v.left < landState.leftX, v.right > landState.rightX]
    this.replicas.forEach(({ cam, dx }, i) => {
      cam.setVisible(shown[i] === true)
      if (!cam.visible) return
      if (cam.width !== main.width || cam.height !== main.height) {
        cam.setSize(main.width, main.height)
      }
      cam.setZoom(main.zoom).setScroll(main.scrollX - dx, main.scrollY)
    })
    if (shown.includes(true)) this.filter()
  }

  // replicas draw what Pascal draws shifted: gears and visual layers above the land (depth > 0),
  // not sky, land (own copies), water or screen-fixed objects
  private filter(): void {
    for (const o of this.scene.children.list) {
      const d = o as GameObjects.GameObject & { depth: number; scrollFactorX?: number }
      const keep = d.depth > 0 && d.scrollFactorX !== 0 && !this.skip.has(o)
      o.cameraFilter = keep ? o.cameraFilter & ~this.mask : o.cameraFilter | this.mask
    }
  }
}

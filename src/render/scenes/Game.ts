import { type Input, Scene } from "phaser"
import type { GameSetup } from "../../data/gameConfig.ts"
import { type LandSource, LandView } from "../landView.ts"
import { generateTemplateLand } from "../templateMap.ts"

const DEBUG_RADIUS = 50

export class Game extends Scene {
  private view!: LandView
  private land!: LandSource

  constructor() {
    super("Game")
  }

  // setup: from the menu (engine config, see data/gameConfig.ts engineConfig); ?seed= for debugging
  init(data: { land?: LandSource; setup?: GameSetup }): void {
    const seed =
      data.setup?.map.seed ??
      new URLSearchParams(location.search).get("seed") ??
      Math.random().toString(36).slice(2)
    this.land = data.land ?? generateTemplateLand(this, seed)
  }

  create(): void {
    const { width, height, pixels } = this.land
    this.view = new LandView(this, width, height, pixels)
    const cam = this.cameras.main
    cam.setBounds(0, 0, width, height).setZoom(Math.max(this.scale.width / width, 0.25))
    cam.centerOn(width / 2, height / 2)

    let dragged = false
    this.input.on("pointermove", (p: Input.Pointer) => {
      if (!p.isDown) return
      dragged ||= p.getDistance() > 8
      cam.scrollX -= (p.x - p.prevPosition.x) / cam.zoom
      cam.scrollY -= (p.y - p.prevPosition.y) / cam.zoom
    })
    this.input.on("pointerdown", () => {
      dragged = false
    })
    this.input.on("pointerup", (p: Input.Pointer) => {
      if (dragged) return
      const r = this.land.explode(Math.round(p.worldX), Math.round(p.worldY), DEBUG_RADIUS)
      this.view.markDirty(r.x, r.y, r.w, r.h)
      this.view.flush()
    })
    this.input.on("wheel", (_p: Input.Pointer, _o: unknown, _dx: number, dy: number) => {
      cam.setZoom(Math.min(2, Math.max(0.1, cam.zoom * (dy > 0 ? 0.9 : 1.1))))
    })
  }
}

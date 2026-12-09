import { type Input, Scene } from "phaser"
import { LandView } from "../landView.ts"

// What the view needs from a generated map; the engine land module will provide it.
export interface LandSource {
  width: number
  height: number
  pixels: Uint32Array // RGBA bytes, see LandView
  // Destroys terrain at world (x, y); returns the changed rect for re-upload.
  explode(x: number, y: number, radius: number): { x: number; y: number; w: number; h: number }
}

const DEBUG_RADIUS = 50

export class Game extends Scene {
  private view!: LandView
  private land!: LandSource

  constructor() {
    super("Game")
  }

  init(data: { land?: LandSource }): void {
    // PORT-HANDOFF(phase3a): replace placeholderLand with the ported GenMap/GenTemplated + DrawExplosion (PLAN.md §11).
    this.land = data.land ?? placeholderLand(4096, 2048)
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

// Dev stand-in so the view is testable before the land generator exists: rolling hills, round holes.
function placeholderLand(width: number, height: number): LandSource {
  const pixels = new Uint32Array(width * height)
  for (let x = 0; x < width; x++) {
    const top = Math.floor(height * (0.55 + 0.15 * Math.sin(x / 300) + 0.05 * Math.sin(x / 47)))
    for (let y = top; y < height; y++) {
      pixels[y * width + x] = ((y >> 4) + (x >> 4)) & 1 ? 0xff_2e_6b_3a : 0xff_25_58_30
    }
  }
  return {
    width,
    height,
    pixels,
    explode(cx, cy, r) {
      const x0 = Math.max(0, cx - r)
      const y0 = Math.max(0, cy - r)
      const x1 = Math.min(width - 1, cx + r)
      const y1 = Math.min(height - 1, cy + r)
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) pixels[y * width + x] = 0
        }
      }
      return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }
    },
  }
}

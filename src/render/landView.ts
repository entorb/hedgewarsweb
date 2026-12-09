import type { GameObjects, Scene, Textures } from "phaser"

// What the view needs from a generated map (engine land module + DrawExplosion).
export interface LandSource {
  width: number
  height: number
  pixels: Uint32Array // RGBA bytes, see LandView
  // Destroys terrain at world (x, y); returns the changed rect for re-upload.
  explode(x: number, y: number, radius: number): { x: number; y: number; w: number; h: number }
}

// Pixel format: one Uint32 per pixel, bytes R,G,B,A in memory (little endian value 0xAABBGGRR),
// so a buffer row maps 1:1 onto ImageData without conversion.
const TILE = 512

interface Tile {
  tex: Textures.CanvasTexture
  img: GameObjects.Image
  x: number
  y: number
  w: number
  h: number
  dirty: boolean
}

// Shows a width×height RGBA buffer as TILE² canvas textures; markDirty + flush re-uploads only touched tiles.
export class LandView {
  private readonly tiles: Tile[] = []
  private readonly cols: number
  private readonly scratch = new Uint32Array(TILE * TILE)

  constructor(
    scene: Scene,
    private readonly width: number,
    private readonly height: number,
    private readonly pixels: Uint32Array,
  ) {
    if (pixels.length !== width * height) throw new Error("LandView: pixel buffer size mismatch")
    this.cols = Math.ceil(width / TILE)
    for (let y = 0; y < height; y += TILE) {
      for (let x = 0; x < width; x += TILE) {
        const w = Math.min(TILE, width - x)
        const h = Math.min(TILE, height - y)
        const key = `land-${x}-${y}`
        if (scene.textures.exists(key)) scene.textures.remove(key)
        const tex = scene.textures.createCanvas(key, w, h)
        if (!tex) throw new Error(`LandView: cannot create texture ${key}`)
        const img = scene.add.image(x, y, key).setOrigin(0, 0)
        this.tiles.push({ tex, img, x, y, w, h, dirty: true })
      }
    }
    this.flush()
  }

  markDirty(x: number, y: number, w: number, h: number): void {
    const x0 = Math.max(0, Math.floor(x / TILE))
    const y0 = Math.max(0, Math.floor(y / TILE))
    const x1 = Math.min(this.cols - 1, Math.floor((x + w - 1) / TILE))
    const y1 = Math.min(Math.ceil(this.height / TILE) - 1, Math.floor((y + h - 1) / TILE))
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const tile = this.tiles[ty * this.cols + tx]
        if (tile) tile.dirty = true
      }
    }
  }

  flush(): void {
    for (const t of this.tiles) {
      if (!t.dirty) continue
      for (let row = 0; row < t.h; row++) {
        const src = (t.y + row) * this.width + t.x
        this.scratch.set(this.pixels.subarray(src, src + t.w), row * t.w)
      }
      const bytes = new Uint8ClampedArray(this.scratch.buffer, 0, t.w * t.h * 4)
      t.tex.putData(new ImageData(bytes, t.w, t.h), 0, 0)
      t.tex.refresh()
      t.dirty = false
    }
  }

  setDepth(depth: number): this {
    for (const t of this.tiles) t.img.setDepth(depth)
    return this
  }
}

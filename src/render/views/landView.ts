import type { GameObjects, Scene, Textures } from "phaser"

// What the view needs from a generated map (engine land module + DrawExplosion).
export interface LandSource {
  width: number // Land size in world pixels
  height: number
  pixels: Uint32Array // RGBA bytes, see LandView; (width/pixelScale) × (height/pixelScale)
  pixelScale: 1 | 2 // 2 = rqBlurryLand half-res LandPixels
  // Destroys terrain at world (x, y); returns the changed rect for re-upload.
  explode(x: number, y: number, radius: number): { x: number; y: number; w: number; h: number }
  // theme.cfg colors as 0xRRGGBB, water opacity 0..1 (uVariables SkyColor, WaterColorArray)
  sky: number
  waterTop: number
  waterBottom: number
  waterOpacity: number
  waterLine: number // cWaterLine
  leftX: number
  rightX: number
  worldEdge: boolean // draw world edge lines at leftX/rightX (WorldEdge <> weNone, no border)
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

// Each canvas has a 1 px border copied from the neighbor tiles (transparent outside the land), the image crops it
// off: linear filtering at the crop edge then blends real neighbor pixels instead of showing a seam.
// Shows a width×height RGBA buffer as TILE² canvas textures; markDirty + flush re-uploads only touched tiles.
export class LandView {
  private readonly tiles: Tile[] = []
  private readonly cols: number
  private readonly scratch = new Uint32Array((TILE + 2) * (TILE + 2))

  private readonly width: number
  private readonly height: number
  private readonly pixels: Uint32Array
  private readonly scale: number

  constructor(scene: Scene, land: Pick<LandSource, "width" | "height" | "pixels" | "pixelScale">) {
    this.scale = land.pixelScale
    this.width = land.width / this.scale
    this.height = land.height / this.scale
    this.pixels = land.pixels
    const { width, height, pixels } = this
    if (pixels.length !== width * height) throw new Error("LandView: pixel buffer size mismatch")
    this.cols = Math.ceil(width / TILE)
    for (let y = 0; y < height; y += TILE) {
      for (let x = 0; x < width; x += TILE) {
        const w = Math.min(TILE, width - x)
        const h = Math.min(TILE, height - y)
        const key = `land-${x}-${y}`
        if (scene.textures.exists(key)) scene.textures.remove(key)
        const tex = scene.textures.createCanvas(key, w + 2, h + 2)
        if (!tex) throw new Error(`LandView: cannot create texture ${key}`)
        const img = scene.add
          .image((x - 1) * this.scale, (y - 1) * this.scale, key) // crop keeps frame coords: skip the border
          .setOrigin(0, 0)
          .setCrop(1, 1, w, h)
          .setScale(this.scale)
        this.tiles.push({ tex, img, x, y, w, h, dirty: true })
      }
    }
    this.flush()
  }

  // rect in world (Land) coordinates
  markDirty(wx: number, wy: number, ww: number, wh: number): void {
    if (ww <= 0 || wh <= 0) return
    // first and last buffer pixel touched by the rect
    // ±1: the neighbor tile's border row/column copies these pixels
    const px0 = Math.floor(wx / this.scale) - 1
    const py0 = Math.floor(wy / this.scale) - 1
    const px1 = Math.ceil((wx + ww) / this.scale)
    const py1 = Math.ceil((wy + wh) / this.scale)
    const x0 = Math.max(0, Math.floor(px0 / TILE))
    const y0 = Math.max(0, Math.floor(py0 / TILE))
    const x1 = Math.min(this.cols - 1, Math.floor(px1 / TILE))
    const y1 = Math.min(Math.ceil(this.height / TILE) - 1, Math.floor(py1 / TILE))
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
      this.fillScratch(t)
      const bytes = new Uint8ClampedArray(this.scratch.buffer, 0, (t.w + 2) * (t.h + 2) * 4)
      t.tex.putData(new ImageData(bytes, t.w + 2, t.h + 2), 0, 0)
      t.tex.refresh()
      t.dirty = false
    }
  }

  // tile pixels plus the 1 px border, zero where outside the buffer
  private fillScratch(t: Tile): void {
    const pw = t.w + 2
    const x0 = Math.max(0, t.x - 1)
    const x1 = Math.min(this.width, t.x + t.w + 1)
    this.scratch.fill(0, 0, pw * (t.h + 2))
    for (let row = 0; row < t.h + 2; row++) {
      const y = t.y + row - 1
      if (y < 0 || y >= this.height) continue
      const src = y * this.width
      this.scratch.set(this.pixels.subarray(src + x0, src + x1), row * pw + x0 - (t.x - 1))
    }
  }

  // uWorld.pas DrawWorld replicateToLeft/Right: a second land image set one playWidth away, sharing the textures
  replicate(dx: number): void {
    for (const t of this.tiles) {
      const { img } = t
      img.scene.add
        .image(img.x + dx, img.y, img.texture.key)
        .setOrigin(0, 0)
        .setCrop(1, 1, t.w, t.h)
        .setScale(this.scale)
        .setDepth(img.depth)
    }
  }

  setDepth(depth: number): this {
    for (const t of this.tiles) t.img.setDepth(depth)
    return this
  }
}

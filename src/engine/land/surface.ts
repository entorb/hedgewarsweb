// SDL surface helpers used by land generation: uRenderUtils.copyToXYFromRect, uTextures.PrettifyAlpha.
// Pixels are in LandPixels byte order (bytes R,G,B,A = value 0xAABBGGRR, Pascal RShift 0 … AShift 24).

// RGBA image in LandPixels byte order, as decoded from theme PNGs (Pascal PSDL_Surface, pitch = w*4).
export interface TRgbaImage {
  width: number
  height: number
  pixels: Uint32Array
}

export const AMask = 0xff_00_00_00

const rgba = (r: number, g: number, b: number, a: number): number =>
  ((a << 24) | (b << 16) | (g << 8) | r) >>> 0

// uRenderUtils.pas:178-229 one pixel: copy when src is opaque or dest is empty, else blend
function blendPixel(src: number, dst: number): number {
  const aT = src >>> 24
  if (aT === 255) return src
  const aD = dst >>> 24
  if (aD === 0) return src
  const mix = (shift: number): number =>
    Math.trunc((((dst >>> shift) & 0xff) * (255 - aT) + ((src >>> shift) & 0xff) * aT) / 255)
  return rgba(mix(0), mix(8), mix(16), aD + Math.trunc(((255 - aD) * aT) / 255))
}

export interface TCopyRect {
  srcX: number
  srcY: number
  srcW: number
  srcH: number
  destX: number
  destY: number
}

// uRenderUtils.pas:166 copies (and alpha-blends) a src rect onto dest at (destX, destY)
export function copyToXYFromRect(src: TRgbaImage, dest: TRgbaImage, r: TCopyRect): void {
  const dX = r.destX - r.srcX
  const dY = r.destY - r.srcY
  let lX = Math.min(r.srcX + r.srcW, src.width) - 1
  if (lX + dX >= dest.width) lX = dest.width - dX - 1
  let lY = Math.min(r.srcY + r.srcH, src.height) - 1
  if (lY + dY >= dest.height) lY = dest.height - dY - 1
  const sp = src.pixels
  const dp = dest.pixels
  for (let iY = r.srcY; iY <= lY; iY++) {
    const srow = iY * src.width
    const drow = (iY + dY) * dest.width + dX
    for (let iX = r.srcX; iX <= lX; iX++) {
      dp[drow + iX] = blendPixel(sp[srow + iX] as number, dp[drow + iX] as number)
    }
  }
}

// uRenderUtils.pas:160
export function copyToXY(src: TRgbaImage, dest: TRgbaImage, destX: number, destY: number): void {
  copyToXYFromRect(src, dest, { srcX: 0, srcY: 0, srcW: src.width, srcH: src.height, destX, destY })
}

// uTextures.pas:129 invisible pixels next to visible ones take their color (bilinear filtering);
// row1/row2 are row start offsets into pixels (row2 < 0 = nil)
function PrettifyAlpha(pixels: Uint32Array, row1: number, row2: number, width: number): void {
  let lpi = true
  for (let i = 0; i < width; i++) {
    const cpi = ((pixels[row1 + i] as number) & AMask) === 0
    if (i > 0 && cpi !== lpi) {
      if (cpi) {
        pixels[row1 + i] = ((pixels[row1 + i - 1] as number) & ~AMask) >>> 0
        lpi = cpi
        continue
      }
      pixels[row1 + i - 1] = ((pixels[row1 + i] as number) & ~AMask) >>> 0
    }
    lpi = cpi
    if (row2 < 0) continue
    const bpi = ((pixels[row2 + i] as number) & AMask) === 0
    if (cpi === bpi) continue
    if (cpi) pixels[row1 + i] = ((pixels[row2 + i] as number) & ~AMask) >>> 0
    else pixels[row2 + i] = ((pixels[row1 + i] as number) & ~AMask) >>> 0
  }
}

// uTextures.pas:197
export function PrettifyAlpha2D(pixels: Uint32Array, height: number, width: number): void {
  const sly = height - 2
  for (let y = 0; y <= sly; y++) PrettifyAlpha(pixels, y * width, (y + 1) * width, width)
  PrettifyAlpha(pixels, (sly + 1) * width, -1, width)
}

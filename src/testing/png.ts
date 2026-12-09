// Node-only test helpers: dump typed-array images to PNG, read reference PNGs, diff them.
import { deflateSync, inflateSync } from "node:zlib"

export interface RgbaImage {
  width: number
  height: number
  data: Uint8Array // RGBA, row-major
}

const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xed_b8_83_20 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function crc32(buf: Uint8Array): number {
  let c = 0xff_ff_ff_ff
  for (const b of buf) c = (CRC_TABLE[(c ^ b) & 0xff] ?? 0) ^ (c >>> 8)
  return (c ^ 0xff_ff_ff_ff) >>> 0
}

function chunk(type: string, data: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length, 0)
  out.write(type, 4, "ascii")
  out.set(data, 8)
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length)
  return out
}

export function encodePng(img: RgbaImage): Buffer {
  const { width, height, data } = img
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) {
    raw.set(data.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr.set([8, 6, 0, 0, 0], 8) // 8-bit RGBA, no interlace
  return Buffer.concat([
    SIG,
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", new Uint8Array()),
  ])
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  if (pa <= pb && pa <= pc) return a
  return pb <= pc ? b : c
}

function unfilter(type: number, cur: Uint8Array, prev: Uint8Array, bpp: number): void {
  for (let i = 0; i < cur.length; i++) {
    const a = i >= bpp ? (cur[i - bpp] ?? 0) : 0
    const b = prev[i] ?? 0
    const c = i >= bpp ? (prev[i - bpp] ?? 0) : 0
    const pred = [0, a, b, (a + b) >> 1, paeth(a, b, c)][type]
    if (pred === undefined) throw new Error(`PNG: bad filter ${type}`)
    cur[i] = ((cur[i] ?? 0) + pred) & 0xff
  }
}

interface PngHeader {
  width: number
  height: number
  channels: number
  idat: Buffer[]
  trns: [number, number, number] | null // RGB images: the transparent color (tRNS)
}

function readChunks(buf: Buffer): PngHeader {
  if (!buf.subarray(0, 8).equals(SIG)) throw new Error("PNG: bad signature")
  const h: PngHeader = { width: 0, height: 0, channels: 0, idat: [], trns: null }
  for (let pos = 8; pos < buf.length; ) {
    const len = buf.readUInt32BE(pos)
    const type = buf.toString("ascii", pos + 4, pos + 8)
    const body = buf.subarray(pos + 8, pos + 8 + len)
    if (type === "IHDR") {
      h.width = body.readUInt32BE(0)
      h.height = body.readUInt32BE(4)
      const [depth, color, , , interlace] = body.subarray(8)
      h.channels = { 2: 3, 6: 4 }[color ?? 0] ?? 0
      if (depth !== 8 || h.channels === 0 || interlace !== 0) {
        throw new Error(`PNG: unsupported depth ${depth} color ${color} interlace ${interlace}`)
      }
    } else if (type === "IDAT") h.idat.push(body)
    else if (type === "tRNS" && h.channels === 3 && len >= 6)
      h.trns = [body.readUInt16BE(0), body.readUInt16BE(2), body.readUInt16BE(4)]
    pos += 12 + len
  }
  return h
}

// shortcut: only 8-bit RGB/RGBA non-interlaced (what the game data and encodePng use); add palette/gray when needed.
export function decodePng(buf: Buffer): RgbaImage {
  const { width, height, channels, idat, trns } = readChunks(buf)
  const rgbAlpha = (p: Uint8Array): number =>
    trns !== null && p[0] === trns[0] && p[1] === trns[1] && p[2] === trns[2] ? 0 : 255
  const raw = inflateSync(Buffer.concat(idat))
  const stride = width * channels
  if (raw.length !== (stride + 1) * height)
    throw new Error("PNG: truncated or oversized image data")
  const data = new Uint8Array(width * height * 4)
  let prev = new Uint8Array(stride)
  for (let y = 0; y < height; y++) {
    const off = y * (stride + 1)
    const cur = Uint8Array.from(raw.subarray(off + 1, off + 1 + stride))
    unfilter(raw[off] ?? 0, cur, prev, channels)
    for (let x = 0; x < width; x++) {
      const d = (y * width + x) * 4
      const rgb = cur.subarray(x * channels, x * channels + 3)
      data.set(rgb, d)
      data[d + 3] = channels === 4 ? (cur[x * channels + 3] ?? 0) : rgbAlpha(rgb)
    }
    prev = cur
  }
  return { width, height, data }
}

// Land mask (Uint16 flags) → gray image: 0 = transparent, any flag = opaque, high byte as brightness.
export function maskToImage(mask: Uint16Array, width: number, height: number): RgbaImage {
  const data = new Uint8Array(width * height * 4)
  for (let i = 0; i < mask.length; i++) {
    const v = mask[i] ?? 0
    const g = v >> 8
    data.set([g, g, g, v === 0 ? 0 : 255], i * 4)
  }
  return { width, height, data }
}

// RGBA pixel buffer in LandView format (Uint32 per pixel, bytes R,G,B,A) → image.
export const pixelsToImage = (px: Uint32Array, width: number, height: number): RgbaImage => ({
  width,
  height,
  data: new Uint8Array(px.buffer, px.byteOffset, width * height * 4),
})

// Count of differing pixels (any channel) + a red-on-gray diff image.
export function diffImages(a: RgbaImage, b: RgbaImage): { count: number; image: RgbaImage } {
  if (a.width !== b.width || a.height !== b.height) {
    throw new Error(`diff: size ${a.width}x${a.height} vs ${b.width}x${b.height}`)
  }
  const data = new Uint8Array(a.data.length)
  let count = 0
  for (let i = 0; i < a.data.length; i += 4) {
    const same =
      a.data[i] === b.data[i] &&
      a.data[i + 1] === b.data[i + 1] &&
      a.data[i + 2] === b.data[i + 2] &&
      a.data[i + 3] === b.data[i + 3]
    if (same) {
      const g = (a.data[i + 3] ?? 0) ? 80 : 0
      data.set([g, g, g, 255], i)
    } else {
      count++
      data.set([255, 0, 0, 255], i)
    }
  }
  return { count, image: { width: a.width, height: a.height, data } }
}

// FNV-1a over the raw bytes: compact per-seed snapshot value for determinism tests.
export function hashTyped(arr: ArrayBufferView): string {
  const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength)
  let h = 0x81_1c_9d_c5
  for (const b of bytes) h = Math.imul(h ^ b, 0x01_00_01_93)
  return (h >>> 0).toString(16).padStart(8, "0")
}

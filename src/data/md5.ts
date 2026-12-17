// MD5 hex digest of a UTF-8 string (RFC 1321): net team owner hash, QCryptographicHash::Md5 in
// QTfrontend/team.cpp teamGameConfig and hwform.cpp playerHash.

const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21]
const K = Array.from({ length: 64 }, (_, i) => Math.trunc(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0) // NOSONAR

/** round function and message word index of step i */
function step(i: number, b: number, c: number, d: number): [f: number, g: number] {
  if (i < 16) {
    return [(b & c) | (~b & d), i]
  }
  if (i < 32) {
    return [(d & b) | (~d & c), (5 * i + 1) % 16]
  }
  if (i < 48) {
    return [b ^ c ^ d, (3 * i + 5) % 16]
  }
  return [c ^ (b | ~d), (7 * i) % 16]
}

function block(h: number[], w: Int32Array): void {
  let [a, b, c, d] = h as [number, number, number, number]
  for (let i = 0; i < 64; i++) {
    const [f, g] = step(i, b, c, d)
    const x = (a + f + (K[i] as number) + (w[g] as number)) | 0 // NOSONAR
    const s = S[(i >> 4) * 4 + (i % 4)] as number
    a = d
    d = c
    c = b
    b = (b + ((x << s) | (x >>> (32 - s)))) | 0 // NOSONAR
  }
  h[0] = ((h[0] as number) + a) | 0 // NOSONAR
  h[1] = ((h[1] as number) + b) | 0 // NOSONAR
  h[2] = ((h[2] as number) + c) | 0 // NOSONAR
  h[3] = ((h[3] as number) + d) | 0 // NOSONAR
}

export function md5(text: string): string {
  const bytes = new TextEncoder().encode(text)
  const len = (((bytes.length + 8) >> 6) + 1) * 64
  const buf = new Uint8Array(len)
  buf.set(bytes)
  buf[bytes.length] = 0x80
  const view = new DataView(buf.buffer)
  view.setUint32(len - 8, (bytes.length * 8) >>> 0, true)
  view.setUint32(len - 4, Math.floor(bytes.length / 2 ** 29), true)
  const h = [0x67_45_23_01, 0xef_cd_ab_89 | 0, 0x98_ba_dc_fe | 0, 0x10_32_54_76] // NOSONAR
  const w = new Int32Array(16)
  for (let off = 0; off < len; off += 64) {
    for (let j = 0; j < 16; j++) {
      w[j] = view.getInt32(off + j * 4, true)
    }
    block(h, w)
  }
  const out = new DataView(new ArrayBuffer(16))
  for (const [i, v] of h.entries()) {
    out.setInt32(i * 4, v, true)
  }
  return Array.from(new Uint8Array(out.buffer), (x) => x.toString(16).padStart(2, "0")).join("")
}

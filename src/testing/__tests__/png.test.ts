import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { decodePng, diffImages, encodePng, hashTyped, maskToImage, pixelsToImage } from "../png.ts"

describe("png helpers", () => {
  it("round-trips encode/decode", () => {
    const data = Uint8Array.from({ length: 3 * 2 * 4 }, (_, i) => (i * 37) & 0xff)
    const img = { width: 3, height: 2, data }
    expect(decodePng(encodePng(img))).toEqual(img)
  })

  it("decodes a real game PNG (all filter types)", () => {
    const png = decodePng(readFileSync("original/share/hedgewars/Data/Themes/Nature/LandTex.png"))
    expect([png.width, png.height]).toEqual([640, 480])
    expect(decodePng(encodePng(png))).toEqual(png)
  })

  it("diffs and masks", () => {
    const a = maskToImage(Uint16Array.of(0, 0x80_00, 0x40_00, 0), 2, 2)
    const b = maskToImage(Uint16Array.of(0, 0x80_00, 0, 0), 2, 2)
    expect(diffImages(a, b).count).toBe(1)
    expect(diffImages(a, a).count).toBe(0)
  })

  it("views LandView pixels (0xAABBGGRR) as RGBA bytes", () => {
    expect([...pixelsToImage(Uint32Array.of(0xff_33_22_11), 1, 1).data]).toEqual([
      0x11, 0x22, 0x33, 0xff,
    ])
  })

  it("hashes bytes stably (FNV-1a)", () => {
    expect(hashTyped(new Uint8Array())).toBe("811c9dc5")
    expect(hashTyped(Uint8Array.from([97]))).toBe("e40c292c")
  })
})

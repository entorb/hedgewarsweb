import { describe, expect, it } from "vitest"
import { TMapGen } from "../../../engine/types.ts"
import { genPreview, PREVIEW_H, PREVIEW_W } from "../mapPreview.ts"

const map = {
  seed: "preview",
  theme: "Nature",
  mapgen: TMapGen.mgRandom,
  templateFilter: 0,
  featureSize: 12,
  mazeSize: 0,
}

describe("genPreview", () => {
  it("is deterministic per seed and has land and air", async () => {
    const a = await genPreview(map)
    expect(a).toHaveLength(PREVIEW_W * PREVIEW_H)
    expect(await genPreview(map)).toEqual(a)
    expect(a.some((v) => v === 255)).toBe(true)
    expect(a.some((v) => v === 0)).toBe(true)
    expect(await genPreview({ ...map, seed: "other" })).not.toEqual(a)
  })
})

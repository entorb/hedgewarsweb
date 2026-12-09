// Phase 3b: GenMaze (uLandGenMaze). Split from land3b.test.ts so vitest runs it in parallel.
import { beforeEach, describe, expect, it } from "vitest"
import { count, gen, resetLand } from "../../testing/land.ts"
import { hashTyped } from "../../testing/png.ts"
import { TMapGen } from "../types.ts"
import { landState } from "./land.ts"

beforeEach(resetLand)

describe("maze generator", () => {
  it.each([0, 3, 5])(
    "GenMaze filter %i is deterministic and leaves sky and solid land",
    (filter) => {
      gen("maze", TMapGen.mgMaze, filter)
      const h = hashTyped(landState.Land)
      expect(landState.MaxHedgehogs).toBe(32)
      expect(landState.hasGirders).toBe(true)
      const solid = count(landState.Land, (v) => v !== 0)
      expect(solid).toBeGreaterThan(landState.Land.length / 10)
      expect(solid).toBeLessThan(landState.Land.length * 0.9)
      gen("maze", TMapGen.mgMaze, filter)
      expect(hashTyped(landState.Land)).toBe(h)
    },
    60_000,
  )
})

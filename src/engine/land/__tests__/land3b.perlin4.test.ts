// Phase 3b: GenPerlin (uLandGenPerlin) filter 4, one file per filter so vitest runs them in parallel.
import { expect, it } from "vitest"
import { perlinProblems } from "../../../testing/land.ts"

// medium islands: 28 + ((14 * 1000000 div 24) * 28) div 1000000
it(
  "GenPerlin filter 4: MaxHedgehogs 44, nothing above minY",
  () => expect(perlinProblems(4, 44)).toEqual([]),
  60_000,
)

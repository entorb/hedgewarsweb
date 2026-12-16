// Phase 3b: GenPerlin (uLandGenPerlin) filter 5, one file per filter so vitest runs them in parallel.
import { expect, it } from "vitest"
import { perlinProblems } from "../../../testing/land.ts"

// large islands: 24 + 13 = 37, made even
it(
  "GenPerlin filter 5: MaxHedgehogs 36, nothing above minY",
  () => expect(perlinProblems(5, 36)).toEqual([]),
  60_000,
)

// Phase 3b: GenPerlin (uLandGenPerlin) filter 0, one file per filter so vitest runs them in parallel.
import { expect, it } from "vitest"
import { perlinProblems } from "../../../testing/land.ts"

// tunnels: 12 + (12 - 1) = 23, made even
it(
  "GenPerlin filter 0: MaxHedgehogs 22, nothing above minY",
  () => expect(perlinProblems(0, 22)).toEqual([]),
  60_000,
)

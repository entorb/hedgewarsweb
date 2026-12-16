// Phase 3b: GenMaze (uLandGenMaze) filter 0, one file per filter so vitest runs them in parallel.
import { expect, it } from "vitest"
import { mazeProblems } from "../../../testing/land.ts"

it(
  "GenMaze filter 0 is deterministic and leaves sky and solid land",
  () => expect(mazeProblems(0)).toEqual([]),
  60_000,
)

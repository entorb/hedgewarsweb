# Land generation (`src/engine/land/`)

- Template table comes from `uLandTemplates.pas` (`scripts/gen_templates.mjs`), not `map_templates.yaml` (unused by 1.0.3).
- Perf: `GenMap` ~0.4 s. No per-pixel helper calls in `FillLand` / `GenLandSurface` rim pass (precomputed row offset). `TryPut` is the hottest path (~4 s per maze map).
- Pascal runs one process per game: `genMap.ts` `initLandModule()` must reset sizes, `MaxHedgehogs`, `LandBackSurface`; `ResizeLand` reallocates `LandPixels` on size or `rqBlurryLand` change.
- Tests take ~60 s: run once, in background. One `GenMap` case per test file (`land3b.*.test.ts`, bodies as `*Problems()` helpers in `src/testing/land.ts`, assert `toEqual([])`): suite wall time = slowest file, and it is CPU-bound.
- ClimbHome (2048×32768) is too big for unit tests: use a synthetic mask. Reproduce a map with `?seed=`.

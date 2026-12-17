# AI (`src/engine/ai/`)

## Behavior

- Unsynced: `random` from `misc.ts` (visualRandom; Pascal `random(0)` = 0, `visualRandom(0)` is NaN).
- Tests on AI level outcomes (`ai.walk.test.ts` "level 5 vs level 1") depend on how many `visualRandom` calls precede them: a new visual-gear consumer can flip them; raise sample count, do not reseed.
- Think results are delayed like Pascal's `SDL_Delay(700)` (`releaseTick`). `BeginThink(Me, deadline)`: worker passes a wall-clock budget (`thinkBudget()`), `stopped()` replaces Pascal's StopThinking. After attacking, a bot re-thinks every 100-400 ticks.
- Weapons with Pascal `proc: nil` (snowball, mine strike, teleport) have no AmmoTest; shared ones map as Pascal (gas bomb/sticky mine → `TestGrenade`, sine gun/minigun → `TestShotgun`).
- Kept quirks: `TestColl*` test one corner twice; `RateShotgun` `gdY := gdX * 0.01`; `TestMolotov` is dead code (bot never picks it).
- `aiThinker.ts` copies Land to the worker in chunks (one 16 MB `slice()` cost 35 ms): keep main-thread tasks small. Measure with the AI match smoke (`src/render/AGENTS.md`).

## Tests (`testing/aiScenario.ts` `weaponGame`)

- Wait for `gstHHThinking` to clear (~750 ticks after turn start). Bot setup: set `h.BotLevel` after `setupGame`.
- Full-arsenal think at 45 s turn takes ~12 s: use `setupGame(seed, 10)` / `weaponGame` `turnTime`.
- Moved hogs need `DeleteCI` + `AddCI`, placed at `GROUND - 9`.
- Bot picks the best enemy: park the second far away or assert `enemiesHurt`. Victims `Health = 30` so kill bonus beats self-damage (dynamite; it drops on the facing side). Kamikaze only wins on a kill (`Health = 20`).
- Cluster/watermelon aim 50 px above target: need a pillar/body in the path. Cake walks around the floating test slab: no target/timing assert.
- Call `Test*` directly only inside a real think (needs `Targets`/`ThinkingHH`).
- `BestActions.actions` keeps stale entries beyond `Count`.
- `snapshot.test.ts` `applySnapshot` clobbers engine globals: keep it last in its file.

## Performance

- Projectile flights test collisions via `beginFlight(Me)` + `flightHit(x, y, r)` (misc.ts; Land, masks, current-hog flag and Me position hoisted per flight). Call `beginFlight` before every new flight loop; Land/Me must not change inside it.
- `flightHit` is ~5 ns/call and ~130 M calls per 11-turn level-3 match: further speedups need fewer steps, not cheaper ones. Keep per-cell `!== 0` in the non-current-hog path (NaN coordinates read `undefined` = hit, as in Pascal port).
- Profile: `node --cpu-prof --cpu-prof-dir=tmp/prof tmp/prof_engine.ts 400000 3`, then `tmp/prof_sum.mjs` (self) / `tmp/prof_incl.mjs <file> BeginThink` (think inclusive). Identical `GameTicks 162873 turns 11` = quick determinism smoke.
- `ai.sync.test.ts`: `BeginThink` on the live gear must leave `stateDigest`, gear State/Message, Land and CheckSum unchanged; action `Time` after the first is a delta from the tick the previous action ran.

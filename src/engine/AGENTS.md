# Engine (`src/engine/`)

AI notes: `ai/AGENTS.md`. Land: `land/AGENTS.md`.

## Port rules

- Faithful 1:1 port. Keep Pascal names (types, fields, constants, enum members, functions; Lua API uses them too); locals may be clearer (`l, r` → `lo, hi`). Each ported function starts with a ref comment: `// uGearsHandlersMess.pas:1234`.
- No TS `enum` (`erasableSyntaxOnly`): `export const TFoo = { a: 0 } as const` + `export type TFoo = (typeof TFoo)[keyof typeof TFoo]` (`scripts/gen_engine_tables.mjs` emits this). Untyped state fields need `X.member as TFoo` (else literal type), sets/arrays `new Set<TFoo>([…])`, `a + 1`/loop counters `as TFoo`. No reverse map: name of a value = `Object.keys(TFoo)[v]` (generated enums are 0..n). Node loads engine modules directly (`node -e "import('./src/engine/x.ts')"`).
- Port unit by unit, bottom-up along Pascal deps. Pre-split big procedures (one helper per loop/`case` branch).
- Fetch Pascal: `codegraph_explore` with exact symbol names (`projectPath: original/`; broad questions return QTfrontend noise), or `awk '/^implementation/{i=1} i&&index($0,"procedure doStepMine(")==1{f=1} f{print} f&&/^end;/{f=0}' <unit>.pas`. List implementations: `awk '/^implementation/{f=1} f && /^(procedure|function) /{print NR": "$0}' <unit>.pas`. Never read `uGearsHandlersMess.pas` or `uScript.pas` whole.
- Test expectations come from Pascal semantics or an oracle run, never intuition. Enum ordinals: `// N` comments in `uTypes.pas`.

## Layout

- Unit globals in `vars` (`variables.ts`), land globals in `landState`; each unit has `initX()`, called by `game.ts` `initEngine()`. Import cycles OK if nothing runs at module load.
- `gears/handlers/`: `uGearsHandlersMess.pas` split by weapon group (DONE.md §3.2), registered in `gears/process.ts` `initGears()`. Split a file past ~1.5k lines.
- Generated tables (`sinTable.ts`, `fixedConsts.ts`, `types.ts`, `ammoz.ts`, `land/templates.ts`): regenerate (`scripts/AGENTS.md`), never hand-edit or read whole. Unused exports → knip `ignoreIssues`, no fake usages.

## Determinism (v3 lockstep with Pascal clients, per-turn checksum)

- Physics in bit-exact `hwFloat` (`fixed.ts`, 32.32); JS floats only where Pascal uses `real`/`extended`.
- No `Math.random`/`Date.now`/`performance.now`. Synced randomness via `random.ts`, same call order incl. every `AddRandomness`. Pascal `random()` (unsynced) → `visualRandom` (`events.ts`), never `GetRandom`.
- Engine never imports data/render/ui: user text = `msg(key, ...args)` (`events.ts`, key = English i18n key), view translates (`formatMsg`, `render/hud/ammoName.ts captionText`). Crate pickup caption = `{ammo, count}`.
- Captions consume synced RNG (`GetEventString` = `GetRandom(variants)`, counts in `eventStrings.ts`): port every call site and evaluate it at the Pascal position. If seed-dependent tests shift, fix the test.
- `div`/`mod` → `Math.trunc(a / b)`/`%`; LongWord `>>> 0` (never `& 0xffffffff`); LongInt wrap `| 0` + `// NOSONAR LongInt wrap`; negate `0 - x`; mask Byte/Word.
- Gear list order, uid assignment, `AddGear` defaults identical to `uGearsList.pas`.
- Exception: visual gears (`visual/`) are render-only, unsynced, ticked by the Game scene (`ProcessVisualGears`), not `tick()`. `AddVisualGear` returns `null` for unhandled kinds.

## Pascal semantics

- `hwFloat` is immutable `{isNegative, Round, Frac}`; ops `hwAdd hwSub hwNeg hwMul hwMulI hwDiv hwDivI hwLt hwGt hwEq`; constants (`_1`, `_0_5`, `cLittle`) in `fixedConsts.ts`.
- Kept quirks: `vector2Angle` never returns 1024, `hwRound` truncates and drops bit 31, `_1div3` rounds up.
- FPC short-circuits: `b := b or TryPut(o)` skips the call (and its `GetRandom`) → `b = b || put(o)`. `and` binds tighter than `or`. `StrToInt` accepts `$` hex.
- FPC `QWord op LongInt` widens to signed Int64 (e.g. `hwDivI` with Round ≥ 2^31, kept as `it.fails`): check other `QWordValue` sites.
- `Extended` is 80-bit on x86-64 FPC but Double on aarch64: golden values for `real`/`extended` from `scripts/golden_build.sh` (aarch64) may differ from x86 clients.
- Nil-able `var Gear` params: return `TGear | null`; hog deleted when `Gear.Hedgehog.Gear !== Gear`.

## Gotchas

- Hot loops: destructure `landState` outside the loop (vitest export getters are slow); no per-iteration allocations.
- Sprites the engine reads (girder, rubber, teleport mask, snow, ice texture, frozen air mine): `land/placement.ts` `setSpriteSurface`; add new ones to both loaders (`landLoader.buildLand`, `testing/sprites.ts`).
- Golden values: `scripts/golden_build.sh` (FPC 3.2.2 in `tmp/fpc/inst`, harness `tmp/golden/golden.pas`) → `tmp/golden/golden.json`; copy to `__tests__/fixtures/golden.json` by hand. Covers uRandom + uFloat; land gen and uCollisions via the land harness (`src/engine/land/AGENTS.md`, `collisions.golden.test.ts`). Expected values come from Pascal, never from running TS.
- `stateDigest()` (`testing/stateDigest.ts`): RNG, gear uid/kind/X/Y/dX/dY, hog HP; reuse for snapshots and the replay oracle line. Coverage: `pnpm test:cov`.
- Replay oracle: `node scripts/replay_demo.mjs <demo.hwd> [--ref <saved hwengine stdout>] [--ts-only] [--out f]` (plain node 26 runs the `.ts` imports). TS line comes from the `turnStart` event (= Pascal `WriteTurnDigest` point). Order as hwengine: `applyConfig` (TD → `gmtDemo`, teams `ExtDriven`) before `SetRandomSeed(seed, true)` + `GenMap`. `e$template_filter 0` = random group via `GetRandom` (`uLand.SelectTemplate`), so "using filter #3" in the hwengine log is normal.
- Demo corpus: `node tmp/hwengine/corpus.mjs [name…]` → `tmp/demos/<name>.hwd` + `.ref.txt` (inputs placed relative to each turn start learned from hwengine; `#` per 65536 ticks), results `tmp/demos/RESULTS.txt`. Shared replay code: `src/testing/replay.ts`; fixtures `__tests__/fixtures/demos/demos.json` (messages as latin1 strings, no binaries). A divergence only in `t=` = turn ended at another tick (state at turn start was equal): look at the previous turn's weapon. Replay under vitest is ~4x slower than plain node (~5 s per 100 k ticks).
- Bisect a desync to the tick: `DBG_FROM=<turn start t> DBG_TO=<t> python3 tmp/hwengine/mkpatch.py` (+ `diff -u a b > oracle.patch`, rebuild) makes hwengine print `TICK` gear lines (kind/X/Y/dX/dY/State/Timer/Health) at `ProcessGears` start; add `;(globalThis as any).__dbgTick?.()` as the first line of TS `ProcessGears`, then `node tmp/ts_tick.mjs <demo> <from> <to> tmp/ts_tick.txt && python3 tmp/tickdiff.py <pas dump> tmp/ts_tick.txt` prints the first differing gear. Remove both hooks after (rerun plain `mkpatch.py` + rebuild). TICK lines carry `ttl=` (TurnTimeLeft); `hwengine-run` keeps only DIGEST lines, so run `tmp/hwengine/out/hwengine … --stats-only <demo>` directly for TICK output.
- Corpus per-demo input scripts: `inputs: <fn>` in a `corpus.mjs` demo entry replaces `turnInputs` (e.g. `ropeInputs`, `r_rope`). Check a demo really reaches a code path: `NODE_V8_COVERAGE=tmp/v8cov node scripts/replay_demo.mjs <demo> --ts-only`, then per-function `ranges[].count` from the JSON (`tmp/ropecov.mjs`).
- Corpus follow-up inputs (`+attack` at turn start + 10.5 s) spill into the next turn when a turn ends early, so they test the next hog's turn-start weapon: web-only behavior (`teams.ts autoSelectWeapon`) must stay off outside `gmtLocal`.
- Port traps found by the oracle: Pascal often copies a field into a local before a call that changes it (`gdX:= Gear^.dX` before the bomb's own `doMakeExplosion` pushes it); keep that order. `SpritesData[spr].Width/Height` with `getDimensions: false` are the `uVariables` constants also in headless hwengine (piano sinks 128 px before deletion).

## Scenario tests (`testing/scenario.ts`: flat land, 2 teams × 2 hogs)

General:

- First turn exists only after `runUntil(() => vars.TurnTimeLeft > 0)`; before that `CurrentHedgehog` is not the first hog.
- `setupTeams(seed, extra, [[name,color,hogCount]], paint)`: same color = one clan (tag team, 3 clans). `AddTeam` leaves `CurrentTeam` on the last team; tag order `[Red, Red2 | Blue]` = Red2, Red, Blue (`Pred(0) mod 2` wraps as LongWord).
- `/skip` applies after the same tick's `TurnTimeLeft` decrement (`TagTurnTimeLeft` = pre-skip `TurnTimeLeft - 1`).
- `vars.TurnClockActive` is still false right after `waitTurn()`: set it before testing `CheckIce` and other turn-clock code.
- Air mines/explosives from `AddGear` have no collision entry until they step: `AddCI(g)` before `AmmoShove`.
- `setupGame(seed, turnTime, paint)`: pass `paint` for walls (an earlier `makeLand` is overwritten).
- `fire(ammo, angle, power)` needs the weapon's attack case; holds `power` % of max ticks (1 = 15 ticks). Power 0 spawns nothing: use 1 for non-charging weapons. Attack runs on the next hog step: `run(1)` before asserting the gear.
- `Damage` becomes `Health` only at turn end or between multishots: `runUntil(() => e.Health < 100)`.
- A `slot` command in the same tick as `+attack` cancels it (browser too: wait ~300 ms between F-key and Space).
- Resting gears are `Active = false`: set `true` after poking `X`/`dX`. `TeamsArray[i].Hedgehogs` always has `cMaxHHIndex + 1` entries: filter `h.Gear`. Hog collision (CI) writes into `Land`: test carved land with `& lfBasic`.
- Teleporting a hog that must be hit via `Land` pixels (hammer, knife, AI rays): `DeleteCI` + `AddCI` (`enemyAtCI` in `weapons.test.ts`).
- Default weapon set lacks some weapons (e.g. sine gun): `SetAmmo(hh, ammo, 9)`.
- Flow (`gears/flow.test.ts`): end a turn with `vars.TurnTimeLeft = 0` + wait for next hog. `cSuddenDTurns = 1` → sudden death and first health decrease at end of turn 4. Set `cCaseFactor`/`cHealthCaseProb` after `setupGame`; `gmDestroy` crate stays until `run(1)`; stSpawn also runs before turn 1.

Per weapon:

- Timed bombs: set `hh.CurAmmoType` before `ParseCommand("timer N")`; `Timer` is 3000 right after launch. Fuse tests: run until `Timer <= 5`, then move the enemy onto the gear.
- Mortar max power: aim `1024 - 20`, `runUntil` 20k.
- Multishot guns: second shot needs `runUntil(() => !vars.isInMultiShoot)` (~2.8 s); assert `Health`, not summed `Damage`.
- Sine gun: whole flight happens inside `fire()`; hurts only via land contact, so aim at ground near the enemy. Minigun: ~600 ticks spin-up. Sniper: first attack only toggles the laser, second shoots.
- Target weapons (girder, teleport, air strikes, bee): `put x y` sets `TargetPoint` (`putTarget` in `weapons.test.ts`). Girder is a utility, turn goes on. Air strikes: `put` itself attacks; find bombs by scanning `vars.GearsList` each tick. Bee: `putTarget` before `fire`; homing overshoots, park it near the target after `Timer === 5000`.
- Mines: armed (`gsttmpFlag`) only with `vars.TurnTimeLeft = 0` or owner gone. Air mine hunts only while `TurnTimeLeft > 0` and not in the turn's first 5 s (`waitTurn()`, park by a hog, run ~6k).
- Fire: half of barrel/case flames are sticky and live ~50k ticks (wait for non-sticky); molotov flames are all sticky, tick slowly: `runUntil(Damage > 0, 30_000)` with `enemyAt(25)`.
- Rope: hook flies only while attack is held; attached = rope gear `State & gstAttacked`; swinging hog has no `gstMoving`. Climb (`+up`) before swinging; don't assert which side of the anchor it ends.
- Steered gears (RC plane, jetpack, birdy): `Message` arrives one tick late (`+right`, `run(20)` = 19 turn steps). Birdy ready when `doStep.name === "doStepBirdyFly"` (~2000 ticks).
- Resurrector drains health only while `gmAttack` is held. Graves keep the dead hog in `Hedgehog`, old uid in `Pos`.
- Tardis: hidden hog leaves `GearsList`; return timer counts only in own clan's turns (set `Timer = 0` at `Pos 4`).
- Cake: walks after ~600 ticks (`Pos 6`), `+attack` starts the 2.25 s fuse.
- Portal: exactly horizontal shots at walls get rejected (Pascal too), aim slightly off; color = `GetAmmoEntry(hh, amPortalGun).Pos`. Ice beam stops at any `Land`, incl. hog CI.
- Ball gun `CollisionMask` resets after leaving the shooter. Mudball shove is weak: assert `dX` right after impact.
- Land gun: aim down (`1700`). Drill strike bombs lose `gsttmpFlag` while drilling. Knife starts with `Radius 4`.
- Port Pascal `or`/`and` chains in order: an early operand may mutate state the later ones read (`WorldWrap` moves `X` on weBounce; rope hook edge check read stale `X`). Don't hoist reads into `const` before the call.
- Rope sync tests (`rope.sync.test.ts`): `AddGear(gtRope)` + set `Hedgehog`, `Message = gmAttack`, `doStepRope(g)` (negates dX/dY, hook moves by `-dX`), then step `g.doStep`. Hedgehog step parts: `park()` in `hedgehog.sync.test.ts` (`DeleteCI` + `Active`).
- Air mine sync tests (`airmine.sync.test.ts`): set `vars.GameTicks` off the seek (`and $FF = 17`) and fall (`and $3F = 15`) ticks, `TurnTimeLeft <= cHedgehogTurnTime - 5000`, `Pos = 0` to skip friction. `cMaxWindSpeed` QWord is 1073742 (0.00025): Power 536871, Pos 1610613.
- Intentionally not ported: creeper (disabled in 1.0.3). Kept Pascal quirk: hammer's `DrawHLinesExplosions` draws almost nothing on generated maps.
- Command sync tests (`commands.sync.test.ts`): Rand commands xor `SDLNet_Read32` of the name (length byte + first 3 chars, big-endian), arg length and GameTicks; `+attack`/`slot`/`nextturn` are not Rand. `seed`/`theme`/`addteam`/`addhh`/`hat` work only until `applyConfig` ends (`endDeveloperMode`, hwengine.pas:465): tests must pass them via `setupGame` extra, not `ParseCommand` afterwards.

## Net mode (`ipc.ts`, gmtNet "TN")

- Handlers send their IPC letter via `send()` (commands.ts) unless `isExternalSource` (set by every `ParseCommand`: 3rd arg or `CurrentTeam.ExtDriven`, as uCommands.pas). `SendIPC` emits `{type:"ipc", msg}` (framed `[len][body][BE16 GameTicks]`) only for gmtNet; local/demo stay silent.
- Host loop: `netFrame(lagMs)` once per frame, then `netTick()` until `false` (= isInLag on a remote turn: wait for messages, feed `ipcReceive(latin1)`). Demo replay uses the same queue (`ParseIPCCommand` + `netTick`).
- Turn-start auto-selection is `gmtLocal` only: a delayed automatic `/setweap` at an ownership change overtakes the peer's new local turn and causes `queue error: w …`; net games transport explicit inputs only.
- `FlushMessages` sends a timestamped `+` every 50 ms on local turns, independent of player input; `scenes/netGame.ts` caps remote catch-up at 100 ticks/frame. Remote engines stop on an empty queue, so sparse keepalives make movement and projectiles jump.
- Loopback test (`__tests__/net.loopback.test.ts`): each peer is a `node:worker_threads` worker running `testing/netPeer.ts` (plain Node loads the `.ts` imports, ~2.5 s for a 14-turn AI game); peers talk over `MessageChannel` + `receiveMessageOnPort`.

# Engine (`src/engine/`)

AI notes: `ai/AGENTS.md`. Weapon porting recipe: PLAN.md "Recipes".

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
- Nil-able `var Gear` params: return `TGear | null`; hog deleted when `Gear.Hedgehog.Gear !== Gear`.

## Gotchas

- Hot loops: destructure `landState` outside the loop (vitest export getters are slow); no per-iteration allocations.
- Sprites the engine reads (girder, rubber, teleport mask, snow, ice texture, frozen air mine): `land/placement.ts` `setSpriteSurface`; add new ones to both loaders (`landLoader.buildLand`, `testing/sprites.ts`).

## Scenario tests (`testing/scenario.ts`: flat land, 2 teams × 2 hogs)

General:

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
- Intentionally not ported: creeper (disabled in 1.0.3). Kept Pascal quirk: hammer's `DrawHLinesExplosions` draws almost nothing on generated maps.

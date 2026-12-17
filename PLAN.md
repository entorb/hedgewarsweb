# Hedgewars Web – Open Work

Port of Hedgewars 1.0.3 (`original/`) to a TypeScript/Phaser 4 PWA. Design, decisions, conventions and notes of finished phases (0–7): [DONE.md](DONE.md) (read only the section you need). Session prompts: [PROMPTS.md](PROMPTS.md).

| Version | Content |
|---|---|
| **v1** | Phases 0-8: local hotseat + AI, all weapons, setup UI, PWA, keyboard/mouse/touch |
| **v2** | Gamepad for hotseat (one pad per team, `input/actions.ts` source, focus-navigable menus) |
| **v3** | Online play on the official server (proto 59): bit-exact engine + Lua + all weapons, WebSocket↔TCP bridge, `QTfrontend/net` protocol port. Details: DONE.md §4b |

## Progress

| Phase | Status |
|---|---|
| 0–7 | done (DONE.md §10) |
| 8 Remaining weapons | done (8a–8i, 8h acceptance; DONE.md §10) |
| 9 Optional | postponed ("Postponed": replay oracle with v3, drawn maps = A6) |
| 10 Display, controls, menus | done (10a–10l; DONE.md §10) |
| 11 Lua + content (A1–A5) | todo |
| 12 Localization (A7) | done: 24 languages (original minus hardly translated bg gl ko zh_CN), `data/lang/<code>.ts` from Qt/Locale + machine-translated rest (`scripts/gen_lang.mjs`), EN locale fallback; Lua locales after 11 |

Item ids (A1…, C4…) below; refs are `unit.Routine:line` in `original/hedgewars/` or Qt files in `original/QTfrontend/`. Size: S < 1 session, M = 1, L = 2–4, XL = more. Per item: validate against the ref first (false positive → verdict in `scripts/parity_verdicts.tsv`). Gap audit method: DONE.md §12.

## Phase 11 – Lua and content

| Id | Missing | Refs | Size | Needs |
|---|---|---|---|---|
| A1 | Lua engine: 167 `lua_register` functions, 168 `ScriptSetInteger` lines, 51 `on*` hooks, achievements, ghost points, custom/fake crates, `/script` + params | `uScript.pas`, `uCommandHandlers.chScript:113`, `uGears.SpawnCustomCrateAt:1147`, `uStats.declareAchievement:605` | XL | – |
| A2 | Game styles (21 scripts in `Scripts/Multiplayer`), style picker, script parameter field | `ui/widget/gamecfgwidget.cpp:109`, `ui/page/pagescheme.cpp:504` | M | A1 |
| A3 | Training, challenges, scenarios (28 + 5 scripts), their menu page and best scores | `ui/page/pagetraining.cpp:110`, `uTeams.SetMissionTeam:490`, `chAddMissionHH:711`, `chSetHHCoords:898` | L | A1 |
| A4 | Campaigns (2 campaigns, 25 scripts), campaign page, progress variables | `ui/page/pagecampaign.cpp:60`, `uCommandHandlers.chCampVar:892` | L | A1, A3 |
| A5 | Mission maps (7 maps with `map.lua`, filtered out in `vite.config.ts:29`) | `ui/widget/mapContainer.cpp:126` | S | A1 |

- 11a spike decides the VM, 5.1 shims (`unpack`, `table.getn`, `%d`, float `tostring`), `script.ts` hook bus. Then API in bulk (11b–11c, Opus), styles (11d), training/missions/mission maps (11e), campaigns (11f).
- `ScriptReader` feeds file bytes into RNG (`AddRandomness`): load scripts through it from the start (determinism, replays need identical ticks).
- Lua VM (2026-12-10, context7, unverified in code): neither candidate is Lua 5.1. fengari = Lua 5.3 in pure JS, synchronous, patchable; wasmoon = Lua 5.4 in WASM, async `createEngine`, `.wasm` defaults to unpkg (must be self-hosted for offline PWA). Scripts (98 files) use `unpack` (24 files), `table.getn` (7), `%d` (39): shims needed in either; 5.3+ prints `5/1` as `5.0` (captions). Recommendation: fengari (sync tick calls, Node tests without async init, number-to-string patchable); risk: unmaintained since ~2020.

## Postponed / not planned

- v3 online multiplayer. Replay oracle first (former 9a, prompt in PROMPTS.md; mandatory before v3, main desync regression test, later also Lua parity: styles/missions are demos with a script):
  - Toolchain: `fpc`/`clang` not installed → Docker image (fpc 3.2 + SDL dev libs) building `original/hedgewars` headless (check `uVariables`/`ArgParsers.pas` options, `-DNOVIDEOREC`, `NOSERVER`). Fallback `tools/pas2c` + clang. Main risk: unchecked whether 1.0.3 `hwengine` runs without SDL video.
  - Patch a tmp copy (never `original/`) to print a per-turn line: GetRandom state, hog HP/X/Y, gear count. `scripts/replay_demo.mjs` feeds the same `.hwd` into the TS engine, prints the same format, reports the first divergence.
  - Demo corpus from the reference engine (config + scripted inputs, no GUI): per weapon, per game flag, per map gen (template, maze, perlin, drawn), AI-vs-AI; gitignored `tmp/demos/`, small subset as vitest fixtures.
  - Self-check: same demo twice is stable in both engines; a perturbed TS constant is reported as divergence.
- Sync unit tests (v3 prerequisite before the replay oracle, cheaper first net; one session per area, Opus for core). Today only `fixed.test.ts` checks against a Pascal transcription; `random.test.ts` and land/AI tests self-snapshot (would freeze a bug):
  - Inventory: suggest `@vitest/coverage-v8` devDependency + `test:cov` script scoped to `src/engine/` (excl. `visual/`); list ported functions (ref comment `// unit.pas:N`) with no/low coverage, core first.
  - Scope: core math + RNG (`fixed.ts`, `random.ts`, `sinTable.ts`, uUtils helpers); land gen (`land/gen*.ts`, objects, placement: Land checksum per seed/gen); gears + collisions (`collisions.ts`, gear list/uid order, `AddGear` defaults, handlers, explosions/damage); commands/config/AI (`commands.ts`, ammo/scheme strings, turn flow, AI only where its output becomes synced commands).
  - Granularity: pure helpers → direct unit tests; weapons/flow → scenario tests (`testing/scenario.ts`) with exact end state.
  - Shared `stateDigest()` in `src/testing/` (RNG state, gear list uid/kind/X/Y/dX/dY, hog HP), `toMatchSnapshot` per scenario; reused by the replay oracle's per-turn line.
  - Open decision, oracle source for golden values: (a) hand-derived / literal transcription in the test like `fixed.test.ts` (no toolchain); (b) small fpc harness compiling only pure units (uFloat, uRandom, uUtils) to print golden tables; (c) full reference engine = replay oracle. Replace the `random.test.ts` self-snapshot via (a) or (b).

| Id | Postponed | Refs | Size |
|---|---|---|---|
| A6 | Hand-drawn maps: generator, map type, editor (draw, erase, shapes, undo, load, save). `mgDrawn` is a shortcut stub in `src/engine/land/genMap.ts:154`; with it `rqLowRes`, GrayScale | `uLand.GenDrawnMap:284`, `uLandPainted.pas`, `uLandGraphics.DrawThickLine:1478`, `ui/page/pagedrawmap.cpp:36` | L |
| A8 | Demos and saves: record, list, play, load, rename, delete, resume; "Save" on stats page (Opus: determinism) | `ui/page/pageplayrecord.cpp:44`, `uTeams.RestoreTeamsFromSave:674` | L |
| C4 | Chat input line: hog say/think/shout (engine `hogsay` exists, no UI), taunt animations, message lines, history | `uChat.pas`, `uCommandHandlers.chTaunt:503`, `uGearsHedgehog.PlayTaunt:1622` | M |
| C5 | Screenshot | `uMisc.MakeScreenshot:251` | S |

Probably not worth porting (decide, then record as N/A in `scripts/parity_verdicts.tsv`): stereo/anaglyph 3D (`TStereoMode`, `cStereo_*`); video recording and videos page; downloadable content browser; feedback button; resolution, proxy, file association and update check options.

## Leftovers (open; tag = phase that takes it, or the session it came from)

- [R] Profiling scripts only in gitignored `tmp/` (`r7_browser.mjs`, `r7_mapprof.mjs`, `r7_srcmap.mjs`, `prof_engine.ts`, `prof_sum.mjs`, `prof_incl.mjs`, `r9_tti.mjs`, `r9_startup.mjs`): move to `scripts/` if kept; `r9_startup.mjs` guards the hand-kept `menuEngine` list in `vite.config.ts` (a new engine import on the menu path pulls the game chunk into startup).
- [R9] Offline: only Nature theme precached, so an offline random game with another theme fails "Map failed" (likely pre-existing); `registerSW.js` not precached. Phaser parse at idle right after menu shows (~0.5 s sluggish at 4× throttle).
- [R6] Per-frame allocations left: `scenes/Hud.ts` `drawTeams` (slice/spread/filter/map, ≤ 8 teams), `syncTimer` writes `--timer` every frame.
- [R8] AI `flightHit` 40 % of AI time at ~5 ns/call: further gain only by fewer trajectory steps (algorithm change, breaks Pascal parity).
- [12] Reset-to-default only for built-in names (deleted built-ins not restorable). Not translated: credits entries, scheme/weapon set/theme/map/hat names. Script `de.lua` follows Lua (11).
- [9] Not browser-checked: splash/droplets, crate spawn portal (use a real crate spawn, hand-made gears never step in the harness), kamikaze pose, Valkyries music/cinematic bars, teleport/tardis anim, feather/egg/note sprites, land gun fuel text, piano pause, jetpack underwater contour, birdy animation, SD sky/flake variants (force `vars.SuddenDeathDmg`; drowning barrel frame missing).
- [9] Skipped visuals: weSea water walls, no-place warning texture, censored kamikaze sprite, sorter linear bar (unclear, not in Qt), crate spawn vgtDust sparkles, explosion Tint, AddBounceEffectForGear sprite, RC plane PlayTaunt, mobile rumble, creeper (disabled in 1.0.3).
- [C4] Chat UI for `hogsay` (AddChatString log skipped, WrapText = greedy space wrap).
- [9] Perf: untraced 16.5 ms engine tick + 127 ms longtasks in the all-weapons AI match.
- [11] Mission maps (11e).
- [9] mgDrawn, `rqLowRes`, multi-frame water sprites, `cRopeLayers` > 1, `Reserved/` hats.
- [10] Menus: delete confirm/alert are native dialogs (no pad nav); colliding team rename keeps the typed name in the input until redraw; built-in scheme/set protection by name only (renamed built-in = deletable). No pad rebinding UI; Settings no longer shows pad glyphs (overlay only).
- [10] D3 quick game simplified vs Qt: approximate map-type weights, no static maps, no random teams/CPU opponent. Hat grids built eagerly (8 × 298 buttons). Tips not precached (offline: no tip). Weapon editor header lacks the icon column. `setup.ts` > 300 lines (split).
- [10] Voices: Victory/Flawless don't clear the queue or fade others (Pascal `AddVoice`); `LastVoiceFailed` fallback gating not ported. Gear timer digit = `max(1, floor(Timer/1000))` (Pascal keeps last texture). Find-hog doesn't set `bShowFinger` (engine state).
- [10] Wrap edge: replica gears draw over near water waves; Forts + wrap and camera-filter cost unchecked. Contour depth 10 assumed.
- [UI batch] Not browser-checked (no Playwright chromium): HUD bars/wind layout on narrow screens, touch aim grid height on short phones, crosshair outline, desktop Fire/Weapons buttons + right-click, rules box. Health graph fix (`flex: none`) is a guess, unconfirmed. iOS PWA resume update check untested on device. Real gamepad untested. v3: turn-start auto weapon is local only, must be sent as `/setweap` for Pascal peers and skipped for `ExtDriven` teams (remote hogs are `BotLevel` 0 too).
- [10] Not browser-checked: team graves, timer/health digits, selected-weapon icon, voice queue, wind L flake/cloud sprites, screen fades, contours, keyboard/pad cursor, key rebinding, F-key weapon caption, team editor dice/voice preview, weapon editor icons, alternative damage numbers, target marker, health bar split lines.

## v1 release remaining

- README: final pass (features, download URL for original assets, credits/GPLv2).
- Deploy: `scripts/deploy.sh`, then offline check (`pnpm build && pnpm preview`, SW reload).
- Full `scripts/run_checks.sh` + Sonar issues (`scripts/get_sonar_issues.sh`) clean.
- Phase 6 gaps if any remain (see DONE.md §10 row 6).

## Recipes

### Per-weapon recipe (pattern set by Bazooka)

1. Scope: `awk '/^implementation/{i=1} i&&index($0,"procedure doStepX(")==1{f=1} f{print} f&&/^end;/{f=0}' original/hedgewars/uGearsHandlersMess.pas`, its `AddGear` case in `uGearsList.pas` (defaults usually already ported in `gears/list.ts`: check `BoomOf` and the per-kind init table), the ammo's branch in `uGearsHedgehog.pas` Attack, `uGearsRender.pas` DrawGear line for the gear kind.
2. Attack: add one entry to `attackCases` in `src/engine/gears/attack.ts` (`c.lx/c.ly/c.xx/c.yy/c.newDx/c.newDy/c.CurWeapon` mirror the Pascal locals; sounds via `PlaySound`). `followAmmo` / `curAmmoGearAmmo` / bounciness / target are already complete.
3. Handler: port `doStepX` (+ `doStepXWork` …) into the group file under `src/engine/gears/handlers/` (`projectiles.ts` grenade/cluster/mortar/melon/…, `guns.ts` shotgun/deagle/sniper, `melee.ts` firepunch/bat/whip/hammer, `airstrikes.ts`, `tools.ts` rope/parachute/girder/teleport, `special.ts`), ref comment with Pascal line, register in `process.ts` `initGears()` (`doStepHandlers[TGearType.gtX] = doStepX`). Missing utils (e.g. `CheckGearsCollision`, `AmmoShove`) go to `gears/utils.ts`; check it first.
4. Visual gears used by the handler (traces, particles): `engine/visual/visualGears.ts` handler + `initKind` + `layerOf`, draw in `render/views/visualView.ts` (queue its sprite in `preloadVisualSprites`). Missing kinds return null, so a handler may call `AddVisualGear` before the kind exists.
5. Render: projectiles that `DrawSpriteRotated` → add to `flightSprites` in `render/views/gearView.ts` (whole texture, 2·Width display); other kinds → own branch in `GearView.update` (keep `update` under complexity 15: move per-kind drawing into a lookup table once a third branch is needed).
6. Sounds: nothing to do in the view (`PlaySound` events, generated `render/audio/sounds.ts`).
7. Test: one `describe` per weapon in `src/engine/gears/weapons.test.ts`: `setupGame`, `waitTurn`, `enemyAt(dist)`, `fire(amX, angle, power)`, then `run(1)` (release is handled on the next hog step), assert gear created/FollowGear or CurAmmoGear, effect (damage via `e.Damage`, `e.Health` after `runUntil(() => e.Health < 100)` since stChDmg applies it at turn end), and the weapon-specific rule (timer, bounces, wind).
8. Ammo menu entry: automatic (icon frame = `AmmoType - 1`, name from `TAmmoStrId`); only verify in the browser with `tmp/` Playwright (see `src/render/AGENTS.md`).
9. Checks + commit per weapon: `pnpm exec biome check --write <files>`, complexity lint, `tsc`, `vitest run <the touched test file>` (full suite once per session), `feat: Add <weapon>`.

### Per-AmmoTest recipe

1. Scope: `awk '/^implementation/{i=1} i&&index($0,"function TestX(")==1{f=1} f{print} f&&/^end;/{f=0}' original/hedgewars/uAIAmmoTests.pas`, plus its table entry (flags) at the top of that file. The weapon itself must already work in the engine (Phase 5/8 attack case + handler), else the bot selects it and nothing happens.
2. Port `TestX` into `src/engine/ai/ammoTests.ts` with a ref comment, add `[TAmmoType.amX]: { proc: TestX, flags: ... }` to `AmmoTests` and drop it from the "Not ported yet" comment. Keep Pascal number types: `real` → JS number, `hwFloat` stays hwFloat; `random(n)` → `random` from `misc.ts` (unsynced, random(0) = 0), never `GetRandom`. Split flight loops / rating into helpers like `flyRocket`/`rateBazookaHit` (complexity 15). `trunc` → `Math.trunc`, `round` → `round` from misc.ts (FPC half-even), `div` → `Math.trunc(a / b)`.
3. Rating helpers already exist in `misc.ts`: `RateExplosion(Me, x, y, r, Flags?)`, `RateShove(Me, {x, y, r, power, kick, gdX, gdY, Flags})` (Pascal positional args → object), `RateShotgun`, `RateHammer`, `TestColl`/`TestCollExcludingMe`/`TestCollExcludingObjects`, `CheckWrap`, `AIrndSign`/`AIrndOffset`, `aiTests.windSpeed`. Missing uUtils helpers go local to ammoTests.ts (see `DxDy2AttackAnglef`).
4. Action building is generic (`ai.ts` `addAttack`: weapon, put, look, timer, aim, fire/oscillating aim, track, AwareExpl) and driven by `Ammoz` propz + `ap`: a test only fills `ap` (Angle, Power, Time, ExplX/Y/R, AttackPutX/Y, AttacksNum).
5. Test: one `it` per weapon in `src/engine/ai/ai.test.ts` (or a new `ai.<group>.test.ts` if slow): `botGame(level)` (setupGame + all hogs BotLevel), `waitTurn()`, restrict the hog's ammo to the tested weapon if others would score higher (set store `Count` to 0), `runUntil(thinking flag cleared)`, assert `aiState.BestActions` selects `amX` (`aia_Weapon` Param), then `runUntil` an enemy `Damage > 0` (or the weapon's effect). Unit-test the pure test fn too if it has branches the scenario misses: build a `TTarget` and call `TestX(curGear(), targ, 1, newAttackParams())`, assert score > `BadTurn`.
6. Checks + commit per test: `rtk bypass pnpm exec biome check --write <files>`, complexity lint, `rtk bypass pnpm exec tsc --noEmit`, `vitest run src/engine/ai`, `feat: Add AI <weapon> test`.

Shared Pascal tests: Gas bomb and Sticky mine → `{ proc: TestGrenade, flags: 0 }`, Sine gun and Minigun → `{ proc: TestShotgun, flags: 0 }`. Pascal leaves amSnowball, amMineStrike, amTeleport at `proc: nil`: don't register them. `RateHammer` (misc.ts) is ported. Register a weapon only together with its attack case. Full-arsenal thinks walk ~1000 px testing all ammo every 4 px (as Pascal): seconds in the worker on big maps, capped by `thinkBudget`.

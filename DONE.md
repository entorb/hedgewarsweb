# Hedgewars Web – Design & History (done work)

Reference for finished work: goals, architecture, key decisions, porting conventions and status. Open work: [PLAN.md](PLAN.md). Improvements beyond the original: [DONE-IMPROVEMENTS.md](DONE-IMPROVEMENTS.md). The detailed per-phase plans and session notes were removed; they are in the git history of this file.

## 1. Goal & Scope

Port Hedgewars 1.0.3 (`original/`, Pascal engine + Qt frontend) to a browser PWA built with TypeScript, Vite and Phaser 4. Not an automatic translation: the ~63k LOC Pascal engine is rewritten as TS, assets (PNG, OGG, YAML, cfg) are reused unchanged.

In scope and done: local hotseat and humans vs AI, generated/image/fort maps, teams, schemes and weapon sets, installable offline PWA.

In progress: online play (v3, PLAN.md). Open: Lua, campaigns/missions (phase 11), map editor. Not planned: video recording.

Rejected: Pascal → `pas2c` → Emscripten/WASM. Output is C + GL/SDL, so renderer and frontend would be rebuilt anyway and the result is hard to maintain. Kept as a reference only.

## 2. Source Analysis

### 2.1 Engine (`original/hedgewars/*.pas`)

| Area | Pascal units | Notes |
|---|---|---|
| Fixed-point math | `uFloat.pas`, `uSinTable.pas` | `hwFloat` = sign + 64-bit QWord (32.32) |
| RNG | `uRandom.pas` | Lagged-Fibonacci, seeded by string, integer-only |
| Main loop | `hwengine.pas` → `uGame.pas` `DoGameTick` → `uGears.pas` `ProcessGears` | 1 game tick = 1 ms, turn state machine |
| Gears | `uGearsList.pas`, `uGearsHandlersMess.pas` (7.1k LOC), `uGearsHandlersRope.pas`, `uGearsHedgehog.pas`, `uGearsUtils.pas`, `uCollisions.pas` | per-kind defaults in `AddGear`, one `doStep*` per weapon state |
| Land | `uLand.pas`, `uLandGenTemplateBased.pas`, `uLandOutline.pas`, `uLandGenMaze.pas`, `uLandGenPerlin.pas`, `uLandObjects.pas`, `uLandGraphics.pas` | `Land[y,x]` mask flags `lfBasic`, `lfIndestructible`, `lfObject`, `lfDamaged`, `lfIce` |
| Teams / commands | `uTeams.pas`, `uCommandHandlers.pas`, `uCommands.pas` | binds → commands (`+left`, `slot 1` …) |
| Ammo | `uAmmos.pas`, `uVariables.pas` (`Ammoz`), `uTypes.pas` | `TAmmoType`, 60 entries |
| AI | `uAI.pas`, `uAIMisc.pas`, `uAIAmmoTests.pas`, `uAIActions.pas`, `uAILandMarks.pas` | runs in a worker in the web port |
| Visual / render / sound | `uVisualGears*.pas`, `uRender*.pas`, `uSound.pas` | visual gears are not synced; render is replaced by Phaser |
| Script | `uScript.pas` | Lua bridge, not ported |

### 2.2 Frontend and data

- Frontend (`original/QTfrontend/`): default schemes (`model/gameSchemeModel.cpp`), weapon sets (`weapons.h`, `hwconsts.h`), team format (`team.h`), key binds (`binds.h`).
- Data (`original/share/hedgewars/Data`, 191 MB): Graphics, Themes, Maps, Sounds, Music, Fonts, Forts, Names, Locale. All formats are browser-native.
- License: GPLv2 code; assets mixed GPL/CC/other (`original/CREDITS`). Ship COPYING and credits.

## 3. Architecture

### 3.1 Principles

- **Engine is pure TS**: no Phaser imports, deterministic, unit-tested in vitest/Node.
- **Phaser 4 is the view**: renders engine state, captures input, plays audio. The view never mutates engine state; input becomes engine commands.
- Engine → view via events (`explosion`, `sound`, `caption`, `landChanged`, `turnStart` …).
- Faithful port first (same names, structure and constants), refactor later, so diffing against Pascal stays possible.
- Fixed 1 ms engine tick, run from accumulated frame time with catch-up cap.
- No physics engine: Hedgewars physics is pixel-mask based.

### 3.2 Layers

| Path | Role |
|---|---|
| `src/engine/` | port of the engine: `fixed.ts`, `random.ts`, `land/`, `gears/` (`handlers/` split by weapon group), `collisions.ts`, `teams.ts`, `ammos.ts`, `commands.ts`, `visual/`, `game.ts` |
| `src/engine/ai/` | AI port (`uAI*`), run in `src/workers/ai.worker.ts` |
| `src/render/` | Phaser scenes (`Boot`, `Game`, parallel `Hud`), land tiles with dirty-rect upload, gear and hog views, sound, backdrop, wrap replicas |
| `src/input/` | action layer (`left`, `jump`, `attack`, `slotN` …) and binds precedence |
| `src/ui/` | HTML/CSS menus over the canvas: menu, setup, team/scheme/weapon editors, settings, stats, controls, pause |
| `src/data/` | cfg/scheme/weapon-set/team parsers, presets (generated), game config → engine commands, IndexedDB persistence |
| `src/testing/` | headless scenario driver, PNG helper, `stateDigest()`, demo replay (`replay.ts`) |

### 3.3 Key technical decisions

- **Bit-exact fixed point from day 1.** v3 is lockstep play with Pascal-compatible clients: any deviation (float rounding, RNG call order, gear list order, `AddRandomness` calls) desyncs from Pascal clients. `fixed.ts` uses sign + two uint32 (hi/lo). BigInt is only the test oracle. Hot paths avoid allocations.
- **RNG and order.** `random.ts` is integer-only. Keep every `GetRandom`/`AddRandomness` call in the Pascal order. No `Math.random` or float math in `engine/` except where Pascal uses `real` (visual gears may use floats). Do not swap `Math.hypot` for `sqrt(x*x+y*y)`, the results differ.
- **Land.** `Land: Uint16Array` and `LandPixels: Uint32Array` (RGBA as `0xAABBGGRR`). Half-res pixels for low-memory devices (`cReducedQuality`). Rendering splits land into 512 px tiles with a 1 px neighbor border, so explosions upload only dirty tiles.
- **Sprites and colors.** `uStore.pas` sprite table becomes a generated table with Phaser spritesheets. Team colors via tint.
- **AI.** `Think` simulates trajectories against land, so it runs in a Web Worker. The worker gets a snapshot (land copy, gears subset, ammo, wind) and returns actions, which the main thread feeds as commands. Tests use an in-process thinker.
- **Input.** Keyboard, mouse, touch and gamepad are sources of named actions. Binds: global settings over defaults (per-team binds were dropped).
- **Persistence.** Teams, schemes, weapon sets, settings and last setup in IndexedDB, with localStorage fallback.
- **PWA.** `vite-plugin-pwa` (Workbox `generateSW`, autoUpdate). Precache app shell and core graphics. Runtime cache for themes, maps, sounds, music and hats. The dev server and `preview` answer 404 for missing `/data/*` files.
- **Assets** are never committed: they are read from `original/` or copied into gitignored dirs at build time. Generated tables from Pascal source (`scripts/gen_*.mjs`) are code and may be committed.

## 5. Pascal → TS porting conventions

- Keep Pascal names (`doStepBomb`, `doMakeExplosion`). Each ported function carries a `// uGearsHandlersMess.pas:<line>` reference comment.
- `PGear` → object refs, `nil` → `null`.
- `div`/`mod` on LongInt → `Math.trunc(a / b)` / `%`. Longword → `>>> 0`, LongInt → `| 0`. Mask Byte/Word wrap-around explicitly.
- Bit flags stay numeric constants (`gstMoving`, `gmLeft`), not string enums. Sets → `Set` or switch. `case` → `switch` or a lookup table.
- Rendering code (`uGearsRender.pas`) goes to `src/render/`, never into the engine.

## 5b. Helper tools (`scripts/`)

| Tool | Purpose |
|---|---|
| `gen_templates.mjs` | `uLandTemplates.pas` → `src/engine/land/templates.ts` (1.0.3 does not read `map_templates.yaml`) |
| `gen_engine_tables.mjs` | `uSinTable.pas` etc. → `sinTable.ts`, `fixedConsts.ts`, `types.ts` |
| `gen_ammoz.mjs` | `uVariables.pas` Ammoz → `src/engine/ammoz.ts` |
| `gen_sprites.mjs` | `SpritesData`/`Soundz` → `render/assets/sprites.ts`, `render/audio/sounds.ts` |
| `gen_frontend_tables.mjs` | `gameSchemeModel.cpp`, `weapons.h` → `src/data/presets.ts` |
| `smoke_game.mjs` | browser smoke check: click through UI, screenshot, fail on page errors (needs `pnpm dev`) |
| `gen_screen_exports.mjs` | PNG and text snapshot of each scene, desktop and mobile; checks touch target size |
| `gen_land_png.mjs` | headless land gen for seed/template/type → PNG, `--diff` against a reference |
| `port_progress.mjs` | Pascal routines vs TS functions carrying `// uX.pas:line` refs |
| `parity_symbols.mjs` | 1.0.3 symbols without a counterpart in `src/` (see §12) |
| `golden_build.sh` | Free Pascal golden harnesses (RNG, float, land, collisions, objects) and the headless reference `hwengine` |
| `replay_demo.mjs` | replay oracle: `.hwd` demo in TS and reference engine, first differing per-turn line ([REFERENCE-ENGINE.md](REFERENCE-ENGINE.md)) |

In-game dev tools (dev build only): `globalThis.__game` handle, debug overlay, click-to-explode, step-one-tick key.

## 6. Testing strategy

- Unit (vitest, Node): fixed math, RNG sequence, template parse, land gen determinism per seed, collisions, damage formula, ammo store parsing, scheme/team serialization.
- Scenario tests: headless engine, e.g. fire a bazooka at angle/power and assert the landing region and damage (`testing/scenario.ts`, `testing/aiScenario.ts`).
- Browser checks (Playwright in `tmp/`): smoke, poses, a full bot-vs-bot match to a winner, offline reload.
- `scripts/run_checks.sh` must pass before the last commit of a feature (biome, tsc, knip, vitest, audit, prek).
- Sync tests (2026-12-17): `pnpm test:cov` coverage, `*.sync.test.ts` line-by-line checks, `stateDigest()`. Golden tests: fixtures from Pascal harnesses (`scripts/golden_build.sh`) and per-turn demo replays against the reference engine (`replay.golden.test.ts`).

## 7. Decisions

- PWA: `vite-plugin-pwa`.
- Fixed point: bit-exact `hwFloat` (v3 net play).
- Gamepad: v2, a source on the action layer.
- Menu UI: plain HTML overlay, focus-navigable.
- Assets: never committed (see §3.3).
- v3 server (2026-12-17, path A″): self-host the Rust `hedgewars-server` (1.1.0-rc2 server 2.6.0 + WebSocket patch from `HedgewarsWeb-other-project`, feature `ws-connections`) in `server/`. Serves proto 59 and 60 side by side, so our proto-59 clients get the full official lobby (rooms, chat, flood control, bans, votes) without a bridge or maintainer consent; WebSocket clients never get local admin (admin via ssh). Rejected: official server (needs WebSocket↔TCP bridge, maintainer consent, all clients behind one IP), self-hosted Haskell `gameServer/` (no WebSocket, GHC on Uberspace), own Node relay (reinvents lobby), WebRTC P2P (TURN hosting, no neutral input order).
- v3 client: ports `QTfrontend/net/newnetclient.cpp` (proto 59) and `uIO.pas` IPC (timed messages, keepalive, 'N' turn checksum); engine messages relayed as base64 `EM`. Codec reuses the other project's `messages.ts` with credit (GPLv2), golden vectors from `server/`.
- Reference engine: built headless (`scripts/golden_build.sh hwengine`, `--stats-only`), `.hwd` replay oracle `scripts/replay_demo.mjs` + fixture test `replay.golden.test.ts` (2026-12-17).
- Mission and campaign content, Lua hooks: phase 11 (PLAN.md).

## 8. Progress

| Phase | Status |
|---|---|
| 0 Tooling | done |
| 1 Skeleton + PWA | done, installable, offline reload verified |
| 2 Engine foundation | done: `fixed.ts` checked vs BigInt, `random.ts`, consts/types, generated tables |
| 3 Terrain | done: templates, maze, perlin, image/mask/fort maps, theme objects, girders, backdrop (sky, water, waves, Sudden Death water and sky tint), half-res. Drawn maps: PLAN.md A6 |
| 4 Gears & hedgehogs | done: gear list, collisions, falling/drowning, hedgehog walk/jump/fall/aim, turn machine, teams, ammo stores, commands; replay oracle matches the reference per turn. Lua/net parts wait for phase 11 / v3 (mission team, gone teams) |
| 5 Weapons batch 1 + game flow | done: bazooka through rope, air strikes, crates, stats screen, Hud, sounds, music, hog poses |
| 6 Setup UI | done (completed in phase 10): menu, setup with map preview, team editor, settings, binds, scheme/weapon editors, touch overlay, persistence. Not ported: PLAN.md A6 drawn maps, A8 demos/saves, C4 chat, C5 screenshot |
| 7 AI | done: worker AI, bot levels, walk/think port, AI scenario tests |
| 8 Remaining weapons | done: bomb family, fire, guns, utilities, melee, digging, mines, bees, kamikaze, plane, jetpack, birdy, cake, tardis, portal, ice gun, audio, visuals |
| 9 Optional | replay oracle done (2026-12-17); drawn maps postponed (PLAN.md A6) |
| 10 Display, controls, menus | done: graves, digits, wrap replicas, target marker, mission panel, global key rebinding, pickers and editors, Options |
| 11 Lua + content | todo (PLAN.md) |
| v3 online | 12a–12d done (PLAN.md v3) |
| 12 Localization | done: 24 languages, `src/data/lang/`, `scripts/gen_lang.mjs` |

## 12. Parity audit (2026-12-10)

Existence audit: is there any counterpart in `src/`? Implementations were not compared and nothing was run; a stub or partial port counts as ported. Open items live in PLAN.md (A1–A8, C4, C5); B1–B10, C1–C3, D1–D8 done in phase 10 (B9 skybox N/A: commented out in Qt 1.0.3).

| Kind (Pascal engine, at audit time) | Ported | N/A | Missing | Lua (`uScript.pas`) |
|---|---|---|---|---|
| Routines | 721 | 437 | 74 | 214 |
| Constants | 512 | 597 | 21 | 4 |
| Types | 91 | 251 | 8 | 0 |
| Enum members | 866 | 71 | 32 | 0 |

- Replaces the routine-coverage and feature-inventory layers of the former VERIFY-PORT-COMPLETE.md plan (`port_progress.mjs` + `parity_na.txt` / `parity_inventory.mjs` were not built; its oracle layer is in PLAN.md "Postponed").
- Tools: `node scripts/parity_symbols.mjs --report` → `tmp/parity/missing.tsv`; model verdicts `scripts/parity_verdicts.tsv`; Qt page checklist `tmp/parity/qt.md`.
- N/A rules (challenge if wrong): whole units (`NA_UNITS` in `scripts/parity_symbols.mjs`: SDL, PNG and Lua C bindings, PhysFS, video recording, TCP IPC, GL renderer/textures/matrix, debug, pas2c support); per symbol: native init/free, SDL/GL/file/command-line plumbing, online play, `rq*` low-quality switches (web always renders full quality).
- Limits: ~1,800 symbols matched by name or `uX.pas:line` ref alone, not model-reviewed; a declared but unused name counts as ported (`mgDrawn`, several `vgt*`). N/A verdicts only spot-checked (a wrong N/A hides a gap). Qt checklist is one model pass, not a symbol audit. `Data/` not audited file by file (`vite.config.ts:11` excludes `Missions/`, `Scripts/`, `Shaders/`, Lua locales).

## 13. Review 2026-12 (Phase R, R1–R9)

- Layers (biome `noRestrictedImports`, `biome.json` overrides): `engine/` imports only `engine/`; `data/` no render/ui/input/workers/scenes; `input/` no render/ui/scenes; `render/` no ui/scenes; `ui/` no render/scenes. `src/scenes/` (Boot/Game/Hud) and `src/app.ts` are the composition layer.
- Settings: `data/settings.ts` store with `onSettingsChange`/`setSetting`; render subscribes (sound, fps). Overlay open flags `data/overlays.ts`; `isTouchDevice` in `input/device.ts`; `Action`/`Binds` types in `data/actionTypes.ts`.
- Engine text: captions/awards/win text are `Msg {key, args}` (`engine/events.ts` `msg()`), translated in `render/hud/ammoName.ts` `captionText` and `data/i18n.ts` `formatMsg`.
- Dirs: `render/{views,hud,audio,assets}`, `ui/{core,overlays,setup}`, tests in sibling `__tests__/`.
- TS: no enums (`as const` objects + same-name type), `erasableSyntaxOnly`; Node loads engine modules with type stripping. No parameter properties.
- Vite 8: `build.rolldownOptions`, `codeSplitting.groups` for phaser.
- Perf measured (R7, 4× CPU throttle, headless swiftshader): startup JS 557 kB gzip (Phaser 64 %); engine tick 3.3 µs (not a hot spot); AI = 73 % of headless CPU. Fixed: Hud timer text redraw, visualView O(n²) sweep + texture resets (frame avg 55.5 → 27.2 ms, p95 100 → 33 ms, different random games), Sentry deferred + no rAF wrap, AI flight collision state hoisted (think 166 → 100 ms/turn, −38 %, bit-identical).
- R9: menu boots without Phaser (`app.ts`); Phaser 357 kB + `game` group ~145 kB (engine/render/scenes, `vite.config.ts` codeSplitting, `includeDependenciesRecursively: false`) load at idle via `scenes/gameChunk.ts`, awaited on game start. Startup JS ~556 → ~57 kB gzip, menu ready 707 → 234 ms (4× throttle, median of 5). Locale via fetch (`data/locale.ts` `loadLocale`); map preview + weapon editor import on demand.
- Not done (below thresholds): per-chunk lazy loading (17 kB total), engine tick paths.

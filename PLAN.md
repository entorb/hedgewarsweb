# Hedgewars Web – Migration Plan (local mode, Phaser 4 PWA)

## 1. Goal & Scope

Port Hedgewars (`original/`, Pascal engine + Qt frontend) to a browser PWA built with TypeScript, Vite and Phaser 4.

In scope:

- Local games: hotseat (N humans, one device) and humans vs AI.
- Generated maps (template, maze, perlin), image maps, forts.
- Teams, schemes, weapon sets: create, edit, persist.
- Installable PWA, playable offline after first load.

Out of scope for now:

- Online multiplayer, `gameServer/`, IPC/net code (`uIO.pas` network part, `uChat.pas` net chat)
- Video recording (`uVideoRec.pas`, `avwrapper/`)
- Map editor / hand-drawn maps (`uLandPainted.pas`, `QTfrontend/drawmapscene*`)
- Campaigns, missions, training (need Lua, see Phase 8)
- Localization beyond English (Phase 9)

Verdict: **feasible**. It is a rewrite of ~63k LOC Pascal engine into TS, not an automatic port. Assets (PNG, OGG, YAML, INI-like cfg) are reusable unchanged.

Rejected alternative: Pascal → `pas2c` (exists in `original/tools/pas2c`) → Emscripten/WASM. Highest fidelity, but output is C + GL/SDL, not TS/Phaser, renderer and frontend must be rebuilt anyway, hard to maintain. Kept as fallback reference only.

## 2. Source Analysis (via codegraph on `original/`)

### 2.1 Engine (`original/hedgewars/*.pas`, ~63k LOC)

| Area | Pascal units | Notes |
|---|---|---|
| Fixed-point math | `uFloat.pas` | `hwFloat` = sign bit + 64-bit QWord (32.32). `hwSqr`, `Distance`, `hwSqrt`, `AngleSin/Cos` (`uSinTable.pas`) |
| RNG | `uRandom.pas` | Lagged-Fibonacci, 64-word circular buffer, seeded by string (`SetRandomSeed`), `GetRandom(m)`, `GetRandomf`, `AddRandomness`. ~100 LOC, port 1:1 |
| Main loop | `hwengine.pas` `MainLoop` → `uGame.pas` `DoGameTick(Lag)` → `uGears.pas` `ProcessGears` | 1 game tick = 1 ms. `ProcessGears` walks gear list, calls `Gear^.doStep`, runs turn state machine (`stDelay`, `stChDmg`, `stSweep`, `stTurnStats`, `stChWin`, `stWater`, `stSpawn`, `stNTurn`…) |
| Gear list | `uGearsList.pas` (`AddGear`, `DeleteGear`, `InsertGearToList`) | `AddGear` sets per-kind defaults (radius, elasticity, friction, timer, doStep) – huge `case` |
| Gear handlers | `uGearsHandlersMess.pas` (7.1k LOC, ~200 `doStep*`), `uGearsHandlersRope.pas`, `uGearsHandlers.pas` | One handler per weapon/projectile state |
| Hedgehog | `uGearsHedgehog.pas` (1.6k) | walking, jumping, attack, ammo switch, pickups, fall damage |
| Utils | `uGearsUtils.pas` (1.9k) | `doMakeExplosion` (30 callers), `ApplyDamage`, `ModifyDamage`, `AmmoShove`, `CheckGearDrowning`, `ShotgunShot`, `SpawnBoxOfSmth` |
| Collision | `uCollisions.pas` | `TestCollisionX/YwithGear` (27 callers), gear-to-gear circles, `CalcSlopeTangent` |
| Land | `uLand.pas` (`GenMap`, `SelectTemplate`), `uLandGenTemplateBased.pas` (`GenTemplated`, `SetPoints`, `Distort2`, `DivideEdges`), `uLandOutline.pas` (`BezierizeEdge`, `FillLand`), `uLandGenMaze.pas`, `uLandGenPerlin.pas`, `uLandObjects.pas` (theme objects, girders), `uLandGraphics.pas` (circle erase, `DrawExplosion`), `uLandTexture.pas`, `uLandUtils.pas` (`ResizeLand`, world edges) | `Land[y,x]` = Word mask: `lfBasic $8000`, `lfIndestructible $4000`, `lfObject $2000`, `lfDamaged $1000`, `lfIce $0800`; `LandPixels` = RGBA |
| Teams / turns | `uTeams.pas`, `uCommandHandlers.pas` (`chNextTurn`) | clans, teams, hogs, turn switching |
| Ammo | `uAmmos.pas`, `uVariables.pas` (`Ammoz` table) | `TAmmoType` 60 entries (`uTypes.pas:164`) |
| Visual effects | `uVisualGears*.pas` (74 handlers) | smoke, explosions, clouds, flakes, captions – non-deterministic, render only |
| AI | `uAI.pas` (`Think`, runs in SDL thread, `SDL_Delay`), `uAIMisc.pas`, `uAIAmmoTests.pas` (per-weapon trajectory tests), `uAIActions.pas`, `uAILandMarks.pas` | |
| Input | `uInputHandler.pas`, `uKeyNames.pas`, `uTouch.pas` | binds → commands (`+left`, `+attack`, `slot 1`…) via `uCommands.ParseCommand` |
| Render | `uRender*.pas`, `uWorld.pas`, `uGearsRender.pas`, `uStore.pas` (sprite table), `uTextures.pas` | OpenGL – replaced by Phaser |
| Sound | `uSound.pas` | SDL_mixer – replaced by Phaser sound |
| Script | `uScript.pas` (4.7k) | Lua bridge, `ScriptCall` hooks (45 call sites: `onGameInit`, `onGameTick`, `onNewTurn`, `onGearAdd`, `onCaseDrop`…) |
| Misc | `uStats.pas`, `uCaptions.pas`, `uLocale.pas`, `uConsts.pas`, `uTypes.pas` | |

### 2.2 Frontend (`original/QTfrontend/`, Qt C++)

- `model/gameSchemeModel.cpp` – default schemes (Default, Pro Mode, Shoppa, …)
- `weapons.h`, `hwconsts.h` (`cDefaultAmmoStore`) – default weapon sets as ammo strings (4 parts: count, probability, delay, crate amount)
- `team.h/.cpp` – team format (name, grave, fort, voice, flag, hats, hog names, bot level)
- `ui/widget/mapContainer.cpp` – map types, template filter, seed (`QUuid`), random theme
- `binds.h` – default key bindings

### 2.3 Data (`original/share/hedgewars/Data`, 191 MB)

| Dir | Size | Use |
|---|---|---|
| Graphics | 7 MB | sprites, `Hedgehog/` anim strips, `Hats/` (300), `Graves/`, `Flags/`, `AmmoMenu/` |
| Themes | 15 MB | `theme.cfg` (sky, border, music, clouds, objects, flakes) + `LandTex.png`, `Sky.png`, `horizont.png`, objects |
| Maps | 24 MB | `map.png`, `mask.png`, `map.cfg`, `preview.png` |
| Sounds | 22 MB | ogg + `voices/` |
| Music | 84 MB | ogg |
| Fonts | 17 MB | DejaVu + CJK (only DejaVu needed initially) |
| Forts | 4 MB | fort maps |
| Names | 0.5 MB | random team/hog names |
| Locale | 11 MB | translations (later) |
| `map_templates.yaml` | 68 KB | template generator input |
| Scripts, Missions | 6.5 MB | Lua (Phase 8) |

All formats are browser-native (PNG, OGG, YAML/text). Safari ≥ 17 plays OGG Vorbis.

License: GPLv2 code; assets mixed GPL/CC/other (see `original/CREDITS`, per-dir `credits.txt`). Port stays GPLv2, ship COPYING + credits.

## 3. Architecture

### 3.1 Principles

- **Engine is pure TS**, zero Phaser imports, deterministic, unit-testable in vitest/Node.
- **Phaser 4 = view layer**: renders engine state, captures input, plays audio.
- Engine ↔ view communication: engine exposes state (gear list, land, teams) + emits events (`explosion`, `sound`, `caption`, `landChanged(rect)`, `turnStart` …). View never mutates engine state; input becomes engine commands.
- Faithful port first (same names, same structure, same constants), refactor later. Keeps diffing against Pascal possible.
- Fixed tick 1 ms engine time, run N ticks per frame from accumulated real time (as `MainLoop`/`DoGameTick`), cap catch-up.
- No physics engine (Arcade/Matter not used): Hedgewars physics is custom pixel-mask based.

### 3.2 Folder layout

```text
index.html
vite.config.ts
tsconfig.json
biome.json                 # ignore original/, dist/
public/
  manifest.webmanifest
  sw.js                    # or generated (see Phase 1)
  icons/                   # gitignored, generated from original/misc/hedgewars.png
  (no data symlink: vite.config.ts `originalData` plugin serves /data from original/ in dev, copies subset to dist/data on build)
src/
  main.ts                  # Phaser.Game config
  engine/
    fixed.ts               # uFloat
    sinTable.ts            # uSinTable
    random.ts              # uRandom
    consts.ts types.ts     # uConsts, uTypes (enums: TGearType, TAmmoType, TSound, TSprite, states gst*)
    variables.ts           # uVariables: game config + Ammoz table
    land/
      land.ts              # Land mask Uint16Array, LandPixels Uint32Array, ResizeLand, world edges
      templates.ts         # parse map_templates.yaml
      genTemplated.ts      # uLandGenTemplateBased
      outline.ts           # uLandOutline
      genMaze.ts genPerlin.ts
      objects.ts           # uLandObjects (theme objects, girders)
      graphics.ts          # uLandGraphics (DrawExplosion, circle fill/erase)
      imageMap.ts          # map.png/mask.png → Land
    collisions.ts          # uCollisions
    gears/
      gear.ts              # TGear class/record
      list.ts              # uGearsList (AddGear defaults, DeleteGear)
      process.ts           # uGears.ProcessGears + turn state machine
      hedgehog.ts          # uGearsHedgehog
      utils.ts             # uGearsUtils
      handlers/            # split uGearsHandlersMess by weapon group
        projectiles.ts     # bomb, shell, cluster, watermelon, hellish, molotov, …
        guns.ts            # shotgun, deagle, sniper, minigun, sinegun
        melee.ts           # firepunch, whip, bat, hammer, knife
        mines.ts           # mine, smine, airmine, dynamite, barrel, case
        airstrikes.ts      # airattack, minestrike, drillstrike, napalm, piano
        tools.ts           # rope, parachute, jetpack, girder, teleport, portal, blowtorch, pickhammer, drill, landgun, icegun, tardis, switcher
        special.ts         # cake, kamikaze, seduction, bee, birdy, rcplane, resurrector, creeper, ballgun …
    visual/                # uVisualGears (render-only effects, may use Math.random)
    teams.ts               # uTeams
    ammos.ts               # uAmmos
    commands.ts            # uCommands + uCommandHandlers (+left, +attack, slot, timer, …)
    stats.ts               # uStats
    script.ts              # ScriptCall hook bus (no-op until Phase 8)
    game.ts                # Game: init(config) + tick(ms) + events
    ai/                    # uAI*, runs in worker
  render/
    scenes/Boot.ts         # load manifest, fonts
    scenes/Menu.ts         # main menu (or DOM overlay)
    scenes/Setup.ts        # local game setup
    scenes/Game.ts         # world render
    scenes/Hud.ts          # parallel scene: health bars, timer, wind, captions, ammo menu
    landView.ts            # LandPixels → texture, dirty-rect updates
    gearView.ts            # gear kind → sprite/anim mapping (port of uGearsRender + uStore sprite table)
    sound.ts               # TSound → Phaser sound keys, voices per team
    input.ts               # keys/pointer/touch → engine commands (uInputHandler binds)
  data/
    cfg.ts                 # parse theme.cfg, map.cfg (key = value lines)
    schemes.ts weapons.ts  # defaults from QTfrontend
    teams.ts               # team model + persistence
    storage.ts             # IndexedDB/localStorage wrapper
  workers/
    ai.worker.ts
```

### 3.3 Key technical decisions

**Fixed point (`hwFloat`) – bit-exact from day 1.** Pascal: `isNegative` + `QWordValue` (Round:Frac 32.32).
Reason: v3 = play on the official server. Net play is lockstep: server only relays inputs, every client simulates. Engine sends a per-turn checksum (`uIO.pas:440` `lastTurnChecksum`) → any deviation (float rounding, RNG call order, gear list order, `AddRandomness` calls) = desync with Pascal clients. Retrofitting exactness later means re-validating every handler, so do it now.

Implementation: sign + two uint32 (`hi` = Round, `lo` = Frac) stored in plain numbers; 64-bit multiply via 16-bit limbs (or `Math.imul` pieces); `hwSqrt`, `Distance`, `AngleSin/Cos` table, `vector2Angle` ported literally. Hot paths use mutable scratch values to avoid allocations. `BigInt` only in tests as reference oracle.
Other exactness rules:

- `uRandom` port is integer-only → exact by construction; keep every `GetRandom`/`AddRandomness` call in the same order as Pascal.
- No `Math.random`/float math inside `engine/` except where Pascal itself uses `real`/`extended` (e.g. `DxDy2Angle`, AI); visual gears may use floats (Pascal visual gears are not synced either).
- Gear list order, uid assignment and per-kind defaults identical to `uGearsList.pas`.
- `vector2Angle`/`AngleSin` tables generated from `uSinTable.pas` verbatim.
- Biome rule/grep check: forbid `Math.random` in `src/engine/` (except `visual/`).

**Land.** `Land: Uint16Array(LAND_WIDTH*LAND_HEIGHT)` (max 4096×2048 = 16 MB as Uint16… = 8M entries ×2 B = 16 MB) and `LandPixels: Uint32Array` same size (32 MB). Acceptable on desktop, tight on mobile → support half-res `LandPixels` like `rqBlurryLand` (`cReducedQuality`).
Render: `LandPixels` → `CanvasTexture`/`DynamicTexture` split into tiles (e.g. 512×512, like `uLandTexture.pas` does with `LANDTEXARW`) so explosions re-upload only dirty tiles.

**Rendering.** World camera with zoom (`uWorld` zoom ranges), parallax sky/horizon layers from theme, water layer with waves (`BlueWater.png`), clouds/flakes as visual gears or Phaser particles. HUD in separate parallel scene with own camera.

**Sprites.** Port `uStore.pas` sprite table (`SpritesData`: file, frame width/height) → Phaser spritesheet loads. Hedgehog anim strips in `Graphics/Hedgehog/am*.png`. Hats 32×32 frames. Team colors via tint (Phaser 4 tint modes; check `v4-new-features` skill) or pre-colored textures (original recolors via surface ops).

**Audio.** Phaser WebAudio sound manager. `TSound` enum → keys. Voices per team (`Sounds/voices/<voice>/`). Music from theme `music =`. Unlock audio on first user gesture.

**AI.** `Think` blocks for up to seconds and simulates trajectories against `Land` → Web Worker. Worker receives snapshot (Land mask as transferable copy, gear list subset, ammo, wind), returns action list (`aia_Weapon`, `aia_Walk`, `aia_attack` …) which main thread feeds as commands with timing. Ported AI tests need a sim-only collision API (`uAIMisc.TestColl*`) – share `collisions.ts`.

**Persistence.** Teams, schemes, weapon sets, settings (volume, binds, quality) in IndexedDB (localStorage fallback, try/catch).

**PWA.** `vite-plugin-pwa` (Workbox, `generateSW`, `registerType: 'autoUpdate'`). Manifest: `name: "Hedgewars Web"`, `short_name: "Hedgewars"` (install prompt, home screen), description marks it as unofficial port, icons generated at build time from `original/misc/hedgewars.png` 512×512 (+ maskable) into gitignored `public/icons/`, display `fullscreen`, orientation `landscape`. Precache: app shell (JS/CSS/HTML) + core graphics + one default theme. `runtimeCaching` CacheFirst for `data/Themes`, `data/Maps`, `data/Sounds`, `data/Music`, `data/Graphics/Hats` (with expiration). Raise `maximumFileSizeToCacheInBytes` only for precached sprites, not music.

**Input abstraction (prepares v2 gamepad).** Input → engine commands goes through one `input.ts` layer with "action" names (`left`, `right`, `up`, `down`, `jump`, `backjump`, `attack`, `switch`, `ammoMenu`, `slotN`, `timerN`, `zoomIn/Out`, `cursor(x,y)`). Keyboard/mouse/touch are sources; gamepad becomes another source in v2. Each team stores its own binding profile (like `Team.Binds` in Pascal), so hotseat players can each have their own controller later.

## 4. Phases

Each phase ends playable/demonstrable, checks green (`scripts/run_checks.sh`), one commit per feature.

### Phase 0 – Tooling (½ day)

- `tsconfig.json` (strict, `moduleResolution: bundler`, `noUncheckedIndexedAccess`).
- `biome.json` ignoring `original/`, `dist/`, `public/data`.
- `vite.config.ts`, `index.html`, `package.json` scripts: `dev`, `build`, `preview`, `test`.
- knip config entry points.
- vitest config (node env for engine tests).
- Fix AGENTS.md: Phaser 3 → Phaser 4 (package has `phaser ^4.2.1`).

### Phase 1 – Skeleton + PWA (1-2 days)

- Phaser 4 game, `Scale.FIT`/`RESIZE`, scenes Boot → Menu (placeholder).
- Asset pipeline (no original asset is ever committed, see §9): dev symlink `public/data` → `original/share/hedgewars/Data` (gitignored); build script copies needed subset (exclude Locale, CJK fonts, Missions, Scripts initially) → keeps `dist` ~100 MB, music lazily cached.
- `vite-plugin-pwa` (manifest + Workbox SW, runtime caching rules from §3.3), installable, offline reload works.
- Dev hook `globalThis.__game`; adapt `gen_screen_exports.mjs` (+ `playwright-core` devDep).
- Acceptance: Lighthouse PWA installable; reload offline shows menu.

### Phase 2 – Engine foundation (3-5 days)

- `fixed.ts`, `sinTable.ts`, `random.ts` (bit-exact, `uRandom` is pure 32-bit integer math), `consts.ts`, `types.ts` enums (`TGearType`, `TAmmoType`, `TSound`, `TSprite`, `TVisualGearType`, `gst*` state flags, `gm*` message flags, `lf*` land flags).
- `fixed.ts` bit-exact (hi/lo uint32 + sign), BigInt oracle in tests.
- Reference engine build (`fpc`) + `gen_golden.sh` → fixtures.
- Tests: RNG sequence for fixed seed matches original engine output; fixed-point ops incl. overflow/negative/`hwRound` truncation edge cases match fixtures.

### Phase 3 – Terrain (1-2 weeks)

- `templates.ts`: parse `map_templates.yaml` (YAML parser needed → small dep `yaml`, or convert once to JSON at build time).
- Port `SelectTemplate`, `GenTemplated` (`SetPoints`, mirror/flip/invert, `Distort2`, `DivideEdges`, `BezierizeEdge`, `FillLand`), `GenMaze`, `GenPerlin`.
- Theme loading (`theme.cfg`), land texturing (`LandTex.png` tiling, border `Border.png`, `PrettifyLandAlpha` optional), theme objects (`uLandObjects.AddThemeObjects`, girders).
- Image maps (`Maps/*/map.png` + optional `mask.png`), forts map (`MakeFortsMap`).
- Render: sky color/gradient, `Sky.png`, `horizont.png` parallax, land texture tiles, water.
- `uLandGraphics.DrawExplosion`/`FillRoundInLand` + dirty-tile upload; debug click = explosion.
- Acceptance: menu → "Generate map" with seed + template filter (All/Small/Medium/Large/Cavern/Wacky) + map type renders same shapes as original for same seed (visual compare with original preview); click blows holes.

### Phase 4 – Gears & hedgehogs (2-3 weeks)

- `gear.ts` (TGear fields: X, Y, dX, dY, Radius, Elasticity, Friction, State, Message, Timer, Health, Damage, Angle, Power, Pos, Tag, Kind, Hedgehog, uid, Karma, …), `list.ts` (`AddGear` defaults per kind), `process.ts` (gear loop + turn state machine).
- `collisions.ts` port (`TestCollisionXwithGear`, `TestCollisionYwithGear`, `TestCollisionXKick/YKick`, `CheckGearsCollision`, `CalcSlopeTangent`, proximity cache).
- `doStepFallingGear` (core bounce physics), `doStepDrowningGear`, `CheckGearDrowning`.
- `hedgehog.ts`: walk (incl. slope climbing), jump/backjump, fall damage, aim angle, power charge, attack, ammo selection, pickups, death/grave.
- `utils.ts`: `doMakeExplosion`, `ApplyDamage`, `ModifyDamage`, `HHHurt`, `AmmoShove`.
- Teams/clans spawn (`AssignHHCoords`, `AddMiscGears`: mines, barrels).
- `commands.ts` + `input.ts`: default binds (arrows, Enter jump, Backspace backjump, Space attack, Tab switch, 1-0 slots, F1-F10, mouse aim for targeted weapons, timer keys 1-5).
- Render hedgehogs (anim strips, hats, name/health tags, team colors), camera follow (`FollowGear`), crosshair.
- Acceptance: 2 teams spawn, walk, jump, fall, drown, turn timer passes turn.

### Phase 5 – Weapons batch 1 + game flow (2-3 weeks)

- Weapons: Grenade, Cluster bomb, Bazooka, Mortar, Shotgun, Desert Eagle, Fire punch, Baseball bat, Mine, Dynamite, Skip, Rope (`uGearsHandlersRope.pas`), Parachute, Girder, Teleport, Airstrike, Low gravity, Extra damage.
- Ammo menu (HUD, `Graphics/AmmoMenu`, `Ammoz` names/icons), ammo counts & delays per weapon set.
- Turn flow: retreat time, damage display (`stChDmg`), health bars sort, crates (`SpawnBoxOfSmth`, health/ammo/utility), wind (`cWindSpeed`, visual bar), sudden death (water rise, health decrease), win detection, end-of-game stats screen.
- Visual gears: explosion, smoke, health tags, captions, bubbles, clouds, flakes.
- Sounds + voices + music.
- Acceptance: full hotseat match to a winner with Default scheme & weapon set (batch 1 weapons only).

### Phase 6 – Local game setup UI (1-2 weeks)

- Menu: Local game, Settings, Credits.
- Team editor: name, hog names (random from `Names/`), hats (300), grave, fort, flag, voice, bot level (Human, AI 1-5). Defaults: 2 sample teams.
- Game setup: add teams (2-8), hog count per team, team color, scheme (defaults from `gameSchemeModel.cpp`), weapon set (defaults from `weapons.h`), map type/seed/filter/theme with live preview (port `GenPreview` → small canvas).
- Scheme & weapon set editors (optional later; first: pick presets).
- Settings: volume, music, quality (half-res land), key binds, fullscreen.
- Persist in IndexedDB.
- UI tech: Phaser DOM elements or plain HTML overlay (simpler for forms; recommended for menus), Phaser for in-game.
- Touch controls (port `uTouch.pas` concepts: on-screen arrows, jump, fire, weapon button, pinch zoom).

### Phase 7 – AI (2-3 weeks)

- Port `uAIMisc` (land/danger analysis, `TestColl*`, `RateExplosion`, `RateShove`), `uAIAmmoTests` (per-weapon test functions, `AmmoTests` table), `uAIActions`, `uAI.Think`/`Walk`.
- Worker protocol, timeouts replacing `SDL_Delay`/`StopThinking`.
- Bot levels 1-5 (accuracy noise).
- Acceptance: human vs AI match; AI uses batch-1 weapons sensibly; UI stays responsive (no main-thread stalls > 16 ms).

### Phase 8 – Remaining weapons (ongoing, 3-6 weeks)

Port remaining `doStep*` handlers in groups (see `handlers/` layout): Bee, Homing, Watermelon, Hellish bomb, Napalm, Molotov, Gas bomb, Ballgun, RC plane, Cake, Kamikaze, Seduction, Drill, Drill strike, Pick hammer, Blow torch, Jetpack, Birdy, Portal gun, Piano, Sine gun, Flamethrower, Sticky mine, Air mine, Hammer, Resurrector, Snowball, Tardis, Land gun, Ice gun, Knife, Rubber, Creeper, Minigun, Switch hog, Mine strike, Vampirism, Invulnerable, Extra time, Laser sight, Sniper rifle.
Each: handler port + AddGear defaults + render + sound + AI test + ammo menu entry + unit test where logic is non-trivial.

### Phase 9 – Optional (v1.x)

- **Lua scripting**: `wasmoon` (Lua in WASM), port `uScript.pas` API (functions `AddGear`, `GetGearPosition`, `SetHealth`, `ShowMission`, … and hooks via `script.ts` bus). Unlocks game styles (`Data/Scripts/Multiplayer/*.lua`: Highlander, Racer, Capture the Flag, …), training, missions, campaigns. Note `ScriptReader` feeds file bytes into RNG (`AddRandomness`) – must replicate for identical behaviour. Lua number semantics must match the bundled `misc/liblua` (Lua 5.1, doubles) – check wasmoon version vs 5.1 differences (required for v3).
- Localization from `Data/Locale/*.txt` / `.lua`.
- Replays/demos: play `.hwd` demo files (comes almost free with bit-exact engine; also main test oracle, see §6).
- Hand-drawn maps & editor.

## 4a. Workflow

- **Session = one phase (or sub-phase).** Start in plan mode with "Phase N of PLAN.md". End: gotchas → `AGENTS.md`, mark progress in §10 below.
- **Port bottom-up along Pascal dependencies:** `uFloat` → `uRandom` → `uConsts`/`uTypes`/`uVariables` → `uLandUtils` → land gen → `uLandGraphics` → `uCollisions` → `uGearsList` → `uGearsUtils` → handlers → `uGears`. Before each unit: codegraph callers/callees to scope the slice.
- **Vertical slices, each runnable, one commit each.** Phase 4: gear falls on land → collision/bounce → hog stands → walks → jumps → drowns → turn timer. Phase 5 starts with Bazooka (exercises explosion, damage, shove, wind, camera).
- **Per-weapon checklist:** handler + `AddGear` defaults + render + sound + ammo menu entry + AI test (Phase 7+) + unit test.
- **Parallel agents (git worktrees) only for independent parts:** land generators (template/maze/perlin), weapon groups in Phase 8. Core (Phases 2, 4) stays sequential.
- **De-risk early:**
  - Benchmark bit-exact `fixed.ts` vs doubles (100 gears tight loop) right after Phase 2.
  - Measure `Land`/`LandPixels` memory on a real phone in Phase 3; decide half-res then.
  - Revisit reference engine decision at end of Phase 3 (cheapest before Phase 4, later diverging handlers are hard to locate).
- **`port_progress.mjs`** built at Phase 4 start: drives the per-session TODO list.

### First sessions

1. Phase 0+1: shell, tooling, PWA, `gen_screen_exports.mjs`.
2. Phase 2: `fixed.ts`, `random.ts`, consts/types + tests + benchmark.
3. Phase 3a: template land gen + land render + click-explosion.
4. Phase 3b: themes, objects, image maps, maze/perlin.
5. Phase 4a: gear loop, collisions, `doStepFallingGear`, first hog on map.

## 4b. Versions

| Version | Content |
|---|---|
| **v1** | Phases 0-8: local hotseat + AI, all weapons, setup UI, PWA, keyboard/mouse/touch |
| **v2** | Gamepad support for hotseat: Phaser gamepad plugin (`input.gamepad`), one pad per team (assign in setup), aim with stick, weapon menu navigation by d-pad, pad-friendly menus (focus navigation in HTML overlay). Only a new input source thanks to `input.ts` action layer |
| **v3** | Online play on official server (protocol `HEDGEWARS_PROTO_VER 59`, `original/CMakeLists.txt:94`): |

v3 details / prerequisites:

- Engine bit-exact (decided above) + Lua scripts (rooms often use game styles) + all weapons + same `AddGear` defaults → full parity required, desync otherwise.
- Browsers cannot open raw TCP; official server (`gameServer/`, Haskell, TCP port 46631) has no WebSocket endpoint → need a WebSocket↔TCP bridge (e.g. websockify-style proxy we host) or ask upstream for WS support.
- Port frontend net protocol (`QTfrontend/net/newnetclient.cpp`, lobby/rooms/teams/config messages) and engine IPC message format (`uIO.pas`: timestamped commands, `+` keepalive, turn checksum) – engine messages are relayed as base64 `EM` packets.
- Same seed/config serialization as Qt frontend (`QTfrontend/game.cpp` → engine config commands: `eseed`, `etheme`, `e$template_filter`, `eammloadt` …). Worth adopting this command format already in v1 as the internal game-config format → v3 reuse.

## 5. Pascal → TS porting conventions

- Keep function names (`doStepBomb`, `doMakeExplosion`) for grep-ability; add `// uGearsHandlersMess.pas:<line>` reference comment at top of each ported function.
- Pointers (`PGear`) → object refs; `nil` → `null`.
- Pascal `div`/`mod` on LongInt → `Math.trunc(a / b)` / `%` (both truncate toward zero, same as Pascal).
- Longword overflow semantics → `>>> 0`; LongInt → `| 0`.
- `inc/dec` with wrap-around on Byte/Word → mask explicitly.
- Bit flags stay numeric constants (`gstMoving`, `gmLeft` …), not TS enums of strings.
- Sets (`[gtA, gtB]`) → `Set` or switch.
- `case` → `switch`; handler dispatch via `gear.doStep = doStepBomb`.
- Rendering code in `uGearsRender.pas` → `render/gearView.ts`, never in engine.

## 5b. Helper tools (`scripts/`)

| Tool | Purpose | Source | When |
|---|---|---|---|
| `copy_assets.mjs` | done inside `vite.config.ts` (`originalData` plugin, no manifest yet). Was: copy needed subset of `original/share/hedgewars/Data` → `dist/data` (gitignored), fail with README hint if `original/` missing, exclude Locale, CJK fonts, Missions…; emit `assets.json` manifest (sprites + frame sizes from `uStore.pas` table) | new | Phase 1 |
| `gen_templates.mjs` | `map_templates.yaml` → `templates.json` at build time (no YAML parser in bundle) | new | Phase 3 |
| `gen_screen_exports.mjs` | PNG + text snapshot (texts, font px, hit targets, `SMALL` < 44 px touch) of every scene, desktop + mobile | adapt `../raptor/scripts/gen_screen_exports.mjs` (needs `globalThis.__game` in dev, `playwright-core` devDep) | Phase 1 onward; essential for menu/HUD/touch review |
| `gen_land_png.mjs` | headless: run TS land gen for seed/template/type → PNG of `Land` mask + `LandPixels`; `--diff` against reference PNG | new | Phase 3 |
| `ref_engine/` notes + `gen_golden.sh` | build original engine (needs `fpc` 3.2, not installed; or `pas2c` + clang) headless to produce oracle data: RNG sequences, `hwFloat` op results, land masks (`flagDumpLand` screenshot path in `hwengine.pas`), `--stats-only` demo runs; output to `src/**/__fixtures__` | new | Phase 2-3 (key for bit-exactness) |
| `replay_demo.mjs` | headless: feed `.hwd` demo (recorded by original engine) into TS engine, print per-turn checksum + hog health/positions; compare with original engine output | new | Phase 4 onward → main desync regression test, mandatory for v3 |
| `port_progress.mjs` | list every Pascal `procedure/function` in `original/hedgewars` (from codegraph DB or regex) vs TS functions carrying `// uX.pas:line` comment → % ported per unit, missing `doStep*` list | new | Phase 4 onward |
| `gen_promo.mjs` | promo screenshot from AI-vs-AI match, picks frame with most action | adapt `../raptor/scripts/gen_promo.mjs` (score = gears count, explosions) | after v1 (store/README) |
| `gen_audio.mjs` | – | not needed: original sounds/music are reused | – |

In-game dev tools (dev build only, `import.meta.env.DEV`): `globalThis.__game` + `__engine` handle for scripts, debug overlay (tick, gear count, FPS, land flags under cursor), click-to-explode, step-one-tick key, seed/state dump to console.

## 6. Testing strategy

- Unit (vitest, Node): fixed math, RNG sequence, YAML template parse, land gen determinism per seed (hash of `Land` array snapshot), collision functions, explosion damage formula, ammo store parsing, scheme/team serialization.
- Scenario tests: headless engine – spawn hog over flat land, fire bazooka at angle/power, assert landing region & damage range.
- Golden/oracle tests (bit-exactness): fixtures from original engine via `gen_golden.sh`; `.hwd` demo replays via `replay_demo.mjs` must match per-turn checksums.
- Visual: `gen_screen_exports.mjs` before/after UI changes; `gen_land_png.mjs --diff` for land gen.
- Manual: browser playthrough checklist per phase; compare generated maps vs original Qt preview for same seed.
- `scripts/run_checks.sh` must pass (types, biome, vitest, knip, audit).

## 7. Risks & mitigations

| Risk | Mitigation |
|---|---|
| Effort (months for parity) | MVP = Phases 0-5 + 6 minimal; weapons incremental |
| Memory on mobile (Land 16 MB + LandPixels 32 MB + GPU textures) | half-res LandPixels, tile textures, cap map size |
| Performance of per-pixel land ops in JS | typed arrays, dirty-rect only, avoid per-tick allocations (mutable fixed numbers in hot loops) |
| Bit-exact fixed point slower than doubles | mutable scratch values, no allocations in gear loop; profile early in Phase 4 |
| No reference engine build (fpc missing) → can't verify exactness | install `fpc` (brew) or use `pas2c`; budget 1-2 days in Phase 2 |
| Official server has no WebSocket (v3) | own WS↔TCP bridge, or upstream contribution |
| Phaser 4 is new (API changes vs v3 docs/tutorials) | use local Phaser skills (`v4-new-features`, `v3-to-v4-migration`) + Context7 |
| Asset size 191 MB | ship subset, runtime caching, lazy music |
| iOS Safari: audio unlock, OGG support (≥17), fullscreen API limits | gesture unlock, fallback to standalone PWA display |
| Licensing of assets | keep credits, GPLv2 |

## 8. Milestones

1. **M1** – Phase 0-1: installable empty PWA.
2. **M2** – Phase 2-3: generated/image maps rendered, destructible.
3. **M3** – Phase 4: hogs move, turns rotate.
4. **M4** – Phase 5: playable hotseat match (MVP).
5. **M5** – Phase 6: proper setup UI, persistence, touch.
6. **M6** – Phase 7: vs AI.
7. **M7** – Phase 8: all weapons.
8. **M8+** – Phase 9 options.

## 9. Decisions & open questions

Decided:

- PWA: `vite-plugin-pwa`.
- Fixed point: bit-exact `hwFloat` from Phase 2 (v3 net play on official server).
- Gamepad: v2, prepared by action-based `input.ts` + per-team binds in v1.
- Menu UI: plain HTML overlay.
- Assets: never committed. Read from `original/` (gitignored, see README) or copied into gitignored dirs (`public/data`, `public/icons`, `dist/`); deploy bundles them into `dist`. Generated tables (`scripts/gen_*.mjs` output from Pascal source) are code, not assets, and may be committed.
- Reference engine (`fpc`, golden data, `.hwd` replay oracle): skipped for now; bit-exactness verified by careful porting + unit tests until needed (latest before v3).

## 10. Progress

| Phase | Status |
|---|---|
| 0 Tooling | done |
| 1 Skeleton + PWA | done (menu placeholder, offline reload verified, precache 3.8 MB) |
| 2 Engine foundation | done (`fixed.ts` vs BigInt oracle, `random.ts`, `consts.ts`, generated `sinTable.ts`/`fixedConsts.ts`/`types.ts`; no golden fixtures, reference engine skipped. Bench: fixed ~6.5x slower than doubles, ~100 ns/op incl. allocation → optimize in Phase 4 if profiling demands) |
| 3 Terrain | todo |
| 4 Gears & hedgehogs | todo |
| 5 Weapons batch 1 + game flow | todo |
| 6 Setup UI | todo |
| 7 AI | todo |
| 8 Remaining weapons | todo |
| 9 Optional | todo |

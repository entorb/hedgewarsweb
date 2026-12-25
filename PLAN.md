# Hedgewars Web – Open Work

Port of Hedgewars 1.0.3 (`original/`) to a TypeScript/Phaser 4 PWA. Design, decisions and finished phases: [DONE.md](DONE.md) (read only the section you need). Session prompts: [PROMPTS.md](PROMPTS.md).

| Version | Content | Status |
|---|---|---|
| **v1** | Local hotseat + AI, all weapons, setup UI, PWA, keyboard/mouse/touch | done except release steps below |
| **v2** | Gamepad (all pads act as one, focus-navigable menus) | done |
| **v3** | Online play on our own server (DONE.md §7) | 12a–12d done, 12e open |

Phases 0–10 and localization done (DONE.md §8). Open: Phase 11 Lua, v3 step 12e.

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
- Lua parity later also through the replay oracle (styles/missions are demos with a script).

## v3 – Online play

Server live: `wss://entorb.net/be/hedgewars` (Uberspace U8, proto 59 and 60 rooms, web clients only: no public TCP port for desktop clients). Setup, deploy, credits: `server/README.md`. Client (12a–12d): `src/net/` codec + `NetClient`, lobby/room UI `src/ui/online/`, config sync `data/netConfig.ts`, engine net mode `engine/ipc.ts`, relay `net/relay.ts` + `scenes/netGame.ts`, hidden tab via `workers/netClock.worker.ts`. Local 2-page AI-vs-AI game: equal DIGEST, hidden page 20 s ok. Fixed the online turn-start auto-`/setweap` queue race (net now keeps Pascal `amNothing` behavior) and 1–2 s remote motion jumps (50 ms keepalives, max 100 catch-up ticks/frame).

Open (12e):

- Cross-browser DIGEST (Firefox/WebKit not installed), real tab switch in headed browsers, one game on the live server (ask user first).
- Game end while hidden waits for visibility (ROUNDFINISHED sent at once); kick during map gen untested; non-ASCII team names in server 'F' (UTF-8 vs latin1) untested.
- Room password prompt, `/me` formatting, stale room player count after leave; rejected team stays in `pendingTeams`.
- Not relayed yet: in-game chat, remote cursor 'P', Lua 'm', spectating.
- Remove `globalThis.__netSetup` debug hook (`ui/online/online.ts`).
- Later, only with a host that has public TCP ports: mixed rooms with desktop clients (needs Lua parity A1, drawn maps A6 or refuse, corpus over all themes/maps).

## Postponed / not planned

| Id | Postponed | Refs | Size |
|---|---|---|---|
| A6 | Hand-drawn maps: generator, map type, editor (draw, erase, shapes, undo, load, save). `mgDrawn` is a shortcut stub in `src/engine/land/genMap.ts:154`; with it `rqLowRes`, GrayScale | `uLand.GenDrawnMap:284`, `uLandPainted.pas`, `uLandGraphics.DrawThickLine:1478`, `ui/page/pagedrawmap.cpp:36` | L |
| A8 | Demos and saves: record, list, play, load, rename, delete, resume; "Save" on stats page (Opus: determinism) | `ui/page/pageplayrecord.cpp:44`, `uTeams.RestoreTeamsFromSave:674` | L |
| C4 | Chat input line: hog say/think/shout (engine `hogsay` exists, no UI; AddChatString log skipped, WrapText = greedy space wrap), taunt animations, message lines, history | `uChat.pas`, `uCommandHandlers.chTaunt:503`, `uGearsHedgehog.PlayTaunt:1622` | M |
| C5 | Screenshot | `uMisc.MakeScreenshot:251` | S |

Probably not worth porting (decide, then record as N/A in `scripts/parity_verdicts.tsv`): stereo/anaglyph 3D (`TStereoMode`, `cStereo_*`); video recording and videos page; downloadable content browser; feedback button; resolution, proxy, file association and update check options.

## Leftovers (open; tag = phase that takes it, or the session it came from)

- [sync] Untested against Pascal: full rope swing (`addRopePoint`/`ropeUndivide`/`ropeHasContact`), `selectLocalAmmo`, `CheckGearsUnderSprite`, `CheckCacheCollision`, collision hit order, land objects (GenLandSurface colorize/edge, rect overflow, `gfDisableLandObjects`, image maps), land gen with `rqLowRes`/other `cFeatureSize`/drawn/forts. `hwDivI` signed Int64 for Round ≥ 2^31 kept as `it.fails`; air mine `Angle=$FFFFFFFF` 32-bit wrap (Lua only).
- [9a] Replay oracle gaps: AI-vs-AI demos need live gmtLocal IPC recording (playback makes all teams ExtDriven); drawn-map demos wait for A6; `doStepDrowningGear` lacks Pascal `WaterOpacity > $FE` instant delete + weSea X shift (opaque-water themes untested); `chSetHat` King/crown/Reserved checks not compared.
- [R] Profiling scripts only in gitignored `tmp/` (`r7_browser.mjs`, `r7_mapprof.mjs`, `r7_srcmap.mjs`, `prof_engine.ts`, `prof_sum.mjs`, `prof_incl.mjs`, `r9_tti.mjs`, `r9_startup.mjs`): move to `scripts/` if kept; `r9_startup.mjs` guards the hand-kept `menuEngine` list in `vite.config.ts`.
- [R9] Offline: only Nature theme precached, so an offline random game with another theme fails "Map failed"; `registerSW.js` not precached. Phaser parse at idle right after menu shows (~0.5 s sluggish at 4× throttle).
- [R6] Per-frame allocations left: `scenes/Hud.ts` `drawTeams` (slice/spread/filter/map, ≤ 8 teams), `syncTimer` writes `--timer` every frame.
- [R8] AI `flightHit` 40 % of AI time at ~5 ns/call: further gain only by fewer trajectory steps (algorithm change, breaks Pascal parity).
- [12] Reset-to-default only for built-in names (deleted built-ins not restorable). Not translated: credits entries, scheme/weapon set/theme/map/hat names. Script `de.lua` follows Lua (11g).
- [9] Not browser-checked: splash/droplets, crate spawn portal (use a real crate spawn, hand-made gears never step in the harness), kamikaze pose, Valkyries music/cinematic bars, teleport/tardis anim, feather/egg/note sprites, land gun fuel text, piano pause, jetpack underwater contour, birdy animation, SD sky/flake variants (force `vars.SuddenDeathDmg`; drowning barrel frame missing).
- [9] Skipped visuals: weSea water walls, no-place warning texture, censored kamikaze sprite, sorter linear bar (unclear, not in Qt), crate spawn vgtDust sparkles, explosion Tint, AddBounceEffectForGear sprite, RC plane PlayTaunt, mobile rumble.
- [9] Perf: untraced 16.5 ms engine tick + 127 ms longtasks in the all-weapons AI match.
- [9] `rqLowRes`, multi-frame water sprites, `cRopeLayers` > 1, `Reserved/` hats.
- [10] Menus: colliding team rename keeps the typed name in the input until redraw; built-in scheme/set protection by name only (renamed built-in = deletable). No pad rebinding UI; Settings no longer shows pad glyphs (overlay only).
- [10] "Random game" simplified vs Qt quick game: approximate map-type weights, no static maps, no random teams/CPU opponent. Hat grids built eagerly (8 × 298 buttons). Tips not precached (offline: no tip). Weapon editor header lacks the icon column. `setup.ts` > 300 lines (split).
- [10] Voices: Victory/Flawless don't clear the queue or fade others (Pascal `AddVoice`); `LastVoiceFailed` fallback gating not ported. Gear timer digit = `max(1, floor(Timer/1000))` (Pascal keeps last texture). Find-hog doesn't set `bShowFinger` (engine state).
- [10] Wrap edge: replica gears draw over near water waves; Forts + wrap and camera-filter cost unchecked. Contour depth 10 assumed.
- [UI] Not browser-checked: HUD bars/wind layout on narrow screens, touch aim grid height on short phones, crosshair outline, desktop Fire/Weapons buttons + right-click, rules box, team graves, timer/health digits, voice queue, wind L flake/cloud sprites, screen fades, contours, keyboard/pad cursor, key rebinding, F-key weapon caption, team editor dice/voice preview, weapon editor icons, alternative damage numbers, target marker, health bar split lines. Health graph fix (`flex: none`) is a guess. iOS PWA resume update check untested on device. Real gamepad untested.

## v1 release remaining

- README: final pass (features, download URL for original assets, credits/GPLv2).
- Deploy: `scripts/deploy.sh`, then offline check (`pnpm build && pnpm preview`, SW reload).
- Full `scripts/run_checks.sh` + Sonar issues (`scripts/get_sonar_issues.sh`) clean.

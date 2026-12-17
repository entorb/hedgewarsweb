# Session prompts

Open work: [PLAN.md](PLAN.md). Run the sessions in order: weapon sessions all edit `attackCases` in `gears/attack.ts`, the handler table in `process.ts` and the `AmmoTests` table, so they run one after another, never in parallel.
If a Sonnet session stops on a needed core change (`fixed.ts`, `collisions.ts`, `process.ts`, `ai/` core), it describes it in the handback; the steer fixes it in a short Opus step before continuing. Open issues of finished sessions go to PLAN.md "Leftovers", tagged with the phase that takes them (else the session id).

## Steering (Opus main session)

```text
You steer Phase <N> of PLAN.md. Per session below of that phase, in order, skipping those marked DONE:
1. Spawn ONE subagent (model = the [tag]; [Opus] sessions you may run yourself), foreground, with: the "Token rules" block + the session prompt + the PLAN.md "Leftovers" lines tagged [<N>] that fit the session + "Budget: <= 60 turns. Hand back <= 15 lines: commits, open issues, gotchas written."
2. After it returns: `git log --oneline -8`, `git diff --stat <before>..HEAD | tail -3`, `set -o pipefail; scripts/run_checks.sh 2>&1 | tail -15` once. Do not read the diff unless checks fail or the handback names a doubt (8h reviews everything).
3. If it stopped on a core change: do that change yourself (short), commit, then go on.
4. If it ran out of budget mid-session: spawn a fresh subagent with the remaining items only (no re-reading of what is committed).
5. Report to the user per session: handback summary + check result, nothing else.
6. Phase end: open issues → PLAN.md "Leftovers" (tagged), drop the phase from PLAN.md/PROMPTS.md, ported features → DONE.md §8 row, web-only additions → DONE-IMPROVEMENTS.md, gotchas → nearest AGENTS.md. Never commit *.md.
```

### Token rules (prepend to every session prompt)

```text
Token rules: read Pascal per routine only (awk recipe in src/engine/AGENTS.md; never sed whole units); read TS only at the functions you change (codegraph_explore on src/; .codegraph exists at repo root). Run checks in one call: `rtk bypass pnpm exec biome check --write <files> && rtk bypass pnpm exec tsc --noEmit | tail -5 && pnpm exec vitest run <one test file> | tail -15`; full suite only once before the last commit. Browser smoke at most once per session: `node scripts/smoke_game.mjs --size 960x540`, prefer text checks (page errors, `__engine` state) over reading the screenshot. Bash output <= 30 lines. One commit per item, each compiles on its own; format `<type>: <Description>`, no body/trailers; never commit *.md or scripts/. Read the area AGENTS.md of dirs you touch. The view never mutates engine state. Core change needed (fixed.ts, collisions, gear loop, AI core): stop and describe it in the handback. Before the last commit `scripts/chk_js_format.sh` must print OK (run plainly, not via rtk; it writes the whole tree).
```

## Phase 11: Lua and content

### [Opus] 11a: Lua spike

```text
Phase 11a Lua spike: decide VM (PLAN.md Phase 11 "Lua VM": fengari vs wasmoon, check with context7), 5.1 shims (unpack, table.getn, %d, float tostring), ScriptReader RNG feed, src/engine/script.ts hook bus (ScriptCall), first API functions needed by Highlander, Highlander end to end. Stop with a go/no-go note in PLAN.md.
```

### [Opus] 11b: API part 1

```text
Phase 11b: port uScript.pas lua_register functions for gears, hedgehogs, teams, land (list via node scripts/parity_symbols.mjs --report, rows from uScript.pas), ScriptSetInteger constants. Test per group.
```

### [Opus] 11c: API part 2 + hooks

```text
Phase 11c: remaining lua_register functions (UI, sound, ammo, camera, mission panel → B4 panel), all on* hooks, achievements, custom/fake crates, ghost points, /script with params.
```

### [Sonnet] 11d: Game styles

```text
Phase 11d: PLAN.md A2: bundle Scripts/Multiplayer (vite.config.ts filter), style picker and script param field in setup, scheme combo like Qt. Smoke each style once headless (no Lua error in first 2 turns).
```

### [Sonnet] 11e: Training, challenges, scenarios, mission maps

```text
Phase 11e: PLAN.md A3 + A5: missions page, SetMissionTeam/chAddMissionHH/chSetHHCoords, best scores persisted, mission maps (map.lua) unfiltered in vite.config.ts.
```

### [Sonnet] 11f: Campaigns

```text
Phase 11f: PLAN.md A4: campaign page, chCampVar progress variables persisted.
```

### [Sonnet] 11g: Script strings

```text
Phase 11g (former 12b): Lua loc() from Data/Locale/<lang>.lua for styles, missions, campaigns; languages as in src/data/lang/ (24 incl. en).
```

## v3: Online play

### [Sonnet] 12e: End-to-end

```text
Phase v3 step 12e (12a–12d done: src/net/, src/ui/online/, engine/ipc.ts, net/relay.ts, scenes/netGame.ts). Context: PLAN.md "v3 – Online play" (open list), src/net/AGENTS.md, src/engine/AGENTS.md "Net mode", server/README.md. Local server: `cd server && cargo build --release -p hedgewars-server --features ws-connections`, binary in /tmp/hedgewarsweb/release/, run with `--port 19631 --ws-port 19010 --reconnect-limit=off` (no --ws-origin = any origin).
1. Two browser contexts play one AI-vs-AI net game on the local server to the end with matching DIGEST; cross-browser (Chrome/Firefox/WebKit) same DIGEST.
2. Fix the open PLAN.md v3 items that fit the budget (room password prompt, stale player count, pendingTeams, game end while hidden), remove the `__netSetup` hook.
3. Ask the user before one game on wss://entorb.net/be/hedgewars or anything touching the live server or deploy.
Reference for wire behavior: original/ (1.0.3, proto 59, codegraph projectPath) QTfrontend/net/newnetclient.cpp, QTfrontend/game.cpp HWGame::ParseMessage, hedgewars/uIO.pas.
```

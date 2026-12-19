# Hedgewars Web

Unofficial web port of <https://hedgewars.org> (<https://github.com/hedgewars/hw>): Phaser 4, Vite 8, TypeScript 7, pnpm, vitest, biome, knip, vite-plugin-pwa.
v1 = local hotseat + AI, v2 = gamepad, v3 = online on own server (`server/`).

Docs: [PLAN.md](PLAN.md) open work; [DONE.md](DONE.md) design, decisions, ported 1.0.3 features (read single sections only); [PROMPTS.md](PROMPTS.md) session prompts; [REFERENCE-ENGINE.md](REFERENCE-ENGINE.md) how to run the replay oracle; [IMPROVEMENTS.md](IMPROVEMENTS.md) open add-ons beyond the original, finished ones → [DONE-IMPROVEMENTS.md](DONE-IMPROVEMENTS.md) (one line: delta vs original + file).
Sister project with same tooling: `../raptor` (reuse only what DONE.md §5b lists; don't read its game code).

Area rules (read if not auto-loaded): `src/engine/` (port, determinism, test gotchas), `src/engine/ai/`, `src/engine/land/`, `src/render/` (assets, sprites, **browser checks**), `src/ui/`, `src/net/`, `src/data/`, `scripts/`, each with its `AGENTS.md`.

## Instructions

- `original/` (gitignored, 1.0.3 source release, GPLv2): engine `hedgewars/*.pas`, Qt frontend `QTfrontend/`, data `share/hedgewars/Data`. Port target 1.0.3 (`HEDGEWARS_PROTO_VER 59`); changing release = re-check v3 protocol compat + README download URL.
- Out of scope there: `project_files/`, `misc/liblua/`, `gameServer/`, `tools/` (except `pas2c` as reference). Browse `Data` with targeted `ls <dir>`/`identify`, never whole trees.
- Codegraph index `original/.codegraph` is lost when `original/` is replaced. Rebuild: `printf '%s\n' project_files/ misc/liblua/ gameServer/ QTfrontend/net/ tools/ share/hedgewars/Data/Locale/ > original/.gitignore && cd original && codegraph init -y . && codegraph index .`
- v3 server templates (gitignored, read-only reference, own codegraph index each; pass `projectPath`): `original-1.1.0-rc2/` (1.1.0 RC, Rust server `rust/hedgewars-server`, proto 60, also serves 59) and `HedgewarsWeb-other-project/` (other web port, git repo: same Rust server + WebSocket patch = our server, Svelte client `web/`, design `docs/web-port/DECISIONS.md`). Rebuild index: rc2 like `original/` (`.gitignore`); other project lists ignores in `.git/info/exclude` (never edit its tracked `.gitignore`).
- Original assets reused unchanged, never committed (only gitignored copies, bundled into build). Keep credits/COPYING.
- Qt frontend images (`original/QTfrontend/res/<folder>`) are served/copied as `data/Frontend/<folder>`: add the path to the `FRONTEND_USED` regex in `vite.config.ts` (dev serving and build copy both use it).
- Own assets (e.g. voice `Default_de`, made by `scripts/gen_voice_de.sh`) go in `assets/Data/` (same layout as `Data`, committed): vite overlays it on `original/` for dev serving, the data index and the build copy.
- Phaser 4 / vite-plugin-pwa APIs: context7 + skills `v4-new-features`, `v3-to-v4-migration` (v4 differs from v3 tutorials).
- American English. Debug scripts/outputs in `./tmp/` (gitignored), not `/tmp/`.
- Update the nearest AGENTS.md after research or when a gotcha cost time. One home per fact; porting status goes to PLAN.md, not AGENTS.md.

## Architecture

- `src/engine/`: pure TS, no Phaser, Node-testable. `Game.tick()` = 1 ms. Emits events (sound, caption, landChanged, explosion); view never mutates engine state.
- `src/scenes/`: Phaser scenes (`Boot`, `Game`, parallel `Hud`). `src/render/`: views (`views/`), HUD (`hud/`), audio, assets, land tiles with dirty-rect upload.
- `src/ui/`: HTML/CSS menu overlay, focus-navigable (gamepad).
- `src/input/`: action layer (`left`, `jump`, `attack`, `slotN` …) → engine commands.
- `src/data/`: cfg/scheme/weapon-set/team parsers; IndexedDB persistence (localStorage fallback).
- `src/workers/ai.worker.ts`: AI (`uAI.Think`).
- `src/net/`: lobby protocol, WebSocket client, game relay (v3); UI in `src/ui/online/`.
- `server/`: Rust game server for v3 (Hedgewars 1.1.0 `hedgewars-server` + WebSocket patch), own Cargo workspace; see `server/README.md`. Checked by `scripts/chk_rs_*.sh` (test, clippy `-D warnings` without `--fix`, cargo-deny advisories with ignores in `server/deny.toml`, cargo-shear); no `cargo fmt`, to keep the vendored code diffable against upstream. Cargo target dir here is `/tmp/hedgewarsweb/` (local cargo config), not `server/target/`.
- Layers (biome-enforced): `engine/` imports only `engine/`; `data/` no `render|ui|input|workers`; `render/` no `ui/`; `net/` only `data/`; settings via `data/settings` change events.
- Game config uses the Qt frontend → engine command format (`eseed`, `etheme`, `eammloadt` …) so v3 can reuse it.

## Session workflow

- One PROMPTS.md session per run, then `/clear`. End: gotchas → AGENTS.md, progress → PLAN.md "Progress"/"Leftovers" (finished notes → DONE.md). No re-planning of settled decisions.
- Cost ≈ turns × context: keep a session ≤ 60 turns / ~120 k context; past that commit, hand back, continue fresh.
- Read single functions (`codegraph_explore` on `src/` or `original/`), never whole files/units. Bash output ≤ 30 lines (`| tail -5`, lists `| cut -c1-300 | head -20`).
- Steered subagents (master spawns one per session): ≤ 2 items, ≤ 30 turns, hand back ≤ 15 lines; split before spawning, never mid-run. Name = task number + model (`8i2 Opus: …`). No `run_checks.sh` inside the agent (master runs it once after handback). No `/compact` there: near budget commit and hand back.
- Subagent research/plan only for phases with unknowns. Mechanical ports (tables, per-weapon items) → Sonnet/Haiku; core (`fixed.ts`, collisions, gear loop, AI) → Opus.

## Parallel agents

- tsc/knip errors or dev-server crashes from another agent's uncommitted files are not yours: note, don't debug (`tsc … | grep -v <their paths>`).
- `biome check --write` and `git add` only your own paths (never `-A`). `git log -3` before committing: your hunks may already be committed.

## Commands

- `pnpm dev|build|preview|test`. Deploy `scripts/deploy.sh`. Sonar `scripts/get_sonar_issues.sh`.
- Per task: `scripts/chk_js_format.sh`. Per feature: biome on own paths, then `scripts/run_checks.sh` (biome, tsc, knip, vitest, audit, prek) once before the last commit.
- Iteration check, one call: `set -o pipefail && rtk bypass pnpm exec biome check --write <files> | tail -3 && rtk bypass pnpm exec tsc --noEmit | tail -5 && pnpm exec vitest run <file> | tail -5`
- rtk traps: biome and tsc need `rtk bypass pnpm exec …` (else writes silently fail, bogus "1 errors", tsc → npx EBADDEVENGINES). Biome file names: `--reporter=concise --diagnostic-level=warn`. Plain `grep` is rejected: `rtk grep`, or `find src -name "*.ts" | xargs awk '/pat/ {print FILENAME":"FNR": "$0}'`. vitest `console.log` is hidden: write to `tmp/*.txt`.
- Dev server: `(nohup pnpm dev >tmp/dev.log 2>&1 &)`, stop `pkill -f "[v]ite"`. `vite preview` runs as `node …/vite.js preview` (`pkill -f "vite preview"` misses it → `vite:command-lock`).
- `pgrep -f`/`pkill -f` match your own shell's command text: unbracketed `vite` kills your shell (exit 144), and a bracket pattern still matches if the same command line contains the plain text.
- Never run two vitest at once (spurious timeouts). Wait in a separate Bash call: `until ! pgrep -f "[v]itest run"; do sleep 3; done`. Stuck: `ps aux | grep "[v]itest"`, kill by PID.
- Profile: `pnpm exec vitest run <file> --pool=forks --execArgv=--cpu-prof --execArgv=--cpu-prof-dir=tmp/prof`, sum self time per `callFrame`. ~20 % under `land.ts:0`/`consts.ts:2` is vitest's export getters (test-only).
- `prek` auto-fixes and lints `*.md` (MD013 already fails on existing docs); don't `git stash` around it.
- Offline check: `pnpm build && pnpm preview`, Playwright: load online, await `navigator.serviceWorker.ready`, `ctx.setOffline(true)` + reload.

## Code style (biome + Sonar, apply up front)

- biome: ≤ 4 params (else options object), cognitive complexity 15 (tests/scripts too), no shadowing. After each file: `biome lint --only=complexity/noExcessiveCognitiveComplexity <file>`, split at once. `case` handlers → lookup table of small functions; long `and`/`or` guards → named predicates.
- biome rules off on purpose: `noUnnecessaryConditions` (type inference sees only field initializers, flags live game state), in `src/engine/` `noImportCycles` + `useMaxParams` (Pascal unit structure/signatures), CSS `noDescendingSpecificity`. Don't "fix" those sites.
- Brace both branches of `if`/`else` (also in chains): the format hook turns braceless ones into an invalid one-liner.
- Sonar avoid: nested template literals/ternaries (use named helper), `TODO` comments, `eval`, backtracking regexes (`\s*`, `.*`, `\n\s*` → `\n[ \t]*`; prefer `split`/`indexOf`), tools via PATH (`join(root, "node_modules/.bin/biome")`), `@font-face` without `font-display`, exported `let` (state object or setter), write-only state, ignored results, unused imports, negated comparisons `!(a > b)` (write `a <= b`; keep only if NaN is possible, with `NOSONAR`), identical `if`/`else if` bodies (join with `||`), `else if` that re-assigns the default (early-return helper), tests without `expect` (`runUntil` alone does not count).
- Sonar prefer: `reject(new Error(…))`, `arr.at(-1)`, `startsWith`, `Set.has` for constant lists, `toHaveLength(n)`, `toBeNull()`, `String.fromCodePoint`, one CSS rule per selector, optional chains, `String.raw` for regex sources with `\\`, `for…of` when the index only reads, one `push(a, b)`, `expect(x & f).toBe(0)` / `.not.toBe(0)`, ≤ 7 helper params, param names matching call-arg roles.
- Sonar false positives: mark with `// NOSONAR` at the flagged line's end **when writing the line**. On a line ending in `{` or `(`, biome moves it to the next line: use inline `/* NOSONAR */` (before `)`, `{` or the parameter list's `(`). Rule-wide ignores only in the SonarCloud UI. Known: S101 Pascal type names, S2681 `;(expr)`, S7749 numeric separators (any grouped fraction like `0.000_25`; biome adds them), S2234 Pascal arg order, S7747 deliberate `[...set]` snapshot, S107 ported signatures, S7758 `charCodeAt` on ASCII, S9382 ordered awaits, S4158 tables filled in `init*()`, S4138 Pascal shuffle loops, S6861 `ExplosionBorderColor`, S2819 worker `onmessage` (no origin there), S7769 in `engine/` (`Math.hypot` is not bit-identical to Pascal's `sqrt(x*x+y*y)`: never swap).

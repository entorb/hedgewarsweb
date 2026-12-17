# Reference engine (replay oracle)

Online play (v3) only works if every player's game computes exactly the same result from the same inputs. To check this, the original Hedgewars 1.0.3 engine (`hwengine`, Free Pascal) is built from `original/` and runs without a window. It plays recorded games (`.hwd` demos), and the web engine plays the same demos. After every turn both print one summary line; the first line that differs points to the desync.

## What gets compared

Once per turn, both engines print a line like:

```text
DIGEST t=31689 rnd=… chk=… gears=12 hogs=100/…/… 85/…/…
```

- `t`: game time in ms when the turn starts
- `rnd`: state of the shared random number generator
- `chk`: game checksum
- `gears`: number of objects in play
- `hogs`: health and position of every hedgehog

The last line, `DIGEST end t=…`, marks the end of the demo.

## Prerequisites (one time)

- Linux, `gcc`, `python3`, `node` (same version as for `pnpm dev`)
- System libraries `libSDL2`, `libGL`, `libpng16` (runtime packages are enough)
- `original/` unpacked as described in [README.md](README.md)
- Free Pascal 3.2.2 installed user-local in `tmp/fpc/inst` (from the `fpc-3.2.2.<arch>-linux.tar` release: base, `units-rtl*` and `units-opengl`)
- Sources downloaded into `tmp/hwengine/ext/`: physfs 3.2.0, SDL2_image 2.8.2, SDL2 2.32.10 headers

The patch that adds the summary line (`tmp/hwengine/oracle.patch`, made by `tmp/hwengine/mkpatch.py`) and the demo generator also live in `tmp/` (gitignored). Back them up before cleaning `tmp/`. `original/` itself is never changed: the build works on a copy.

## Build

```sh
scripts/golden_build.sh hwengine
```

The result is `tmp/hwengine/out/hwengine`.

## Compare one demo

```sh
node scripts/replay_demo.mjs tmp/demos/r1.hwd
```

The script runs both engines and prints `MATCH <n> lines`, or the first differing line and field (for hedgehogs, which one). On a divergence it exits with code 1.

Options:

- `--ref <file>`: use saved reference output instead of running `hwengine`
- `--ts-only`: run only the web engine
- `--out <file>`: save the web engine's lines

Reference engine alone: `scripts/golden_build.sh hwengine-run <demo.hwd>`.

## Demo collection

```sh
node tmp/hwengine/corpus.mjs           # all demos
node tmp/hwengine/corpus.mjs w_grenade # one demo
```

This writes `tmp/demos/<name>.hwd` and the reference output `<name>.ref.txt`. The demos are scripted, not played by hand:

- `w_*`: one per weapon group
- `f_*`: game flag combinations
- `m_maze`, `m_perlin`: map generators (the others use templates)
- `r_*`: rope swings

`tmp/demos/RESULTS.txt` lists the last result per demo. On 2026-12-17, all demos matched.

## Automatic test

A small set of demos and their reference lines is committed in `src/engine/__tests__/fixtures/demos/demos.json`. It is checked by `src/engine/__tests__/replay.golden.test.ts`, which runs with the normal tests (`pnpm test`, `scripts/run_checks.sh`) and does not need the reference engine.

## Not covered yet

- AI-vs-AI games: demo playback never lets the AI think, so these would need a live recording.
- Hand-drawn maps (not ported yet).
- Teams leaving or rejoining a game.

Technical details (patch internals, build gotchas, step-by-step debugging): `tmp/hwengine/README.txt` and the "Gotchas" section of `src/engine/AGENTS.md`.

# Hedgewars Web - Unofficial port

[![Lines of Code](https://sonarcloud.io/api/project_badges/measure?project=entorb_hedgewarsweb&metric=ncloc)](https://sonarcloud.io/summary/overall?id=entorb_hedgewarsweb)
[![Security issues](https://sonarcloud.io/api/project_badges/measure?project=entorb_hedgewarsweb&metric=software_quality_security_issues)](https://sonarcloud.io/summary/overall?id=entorb_hedgewarsweb)

Unofficial port of [Hedgewars](https://hedgewars.org) / [github.com/hedgewars/hw](https://github.com/hedgewars/hw) to web tech stack using Typescript and Phaser 4

Proof of concept

## Status

- Main game migrated (see [DONE.md](DONE.md))
- Local hotseat and humans vs AI, all 1.0.3 weapons, generated and image maps, setup and editors, key binds, touch controls
- Engine rewritten in TypeScript, no Phaser imports, deterministic; fixed-point math and RNG ported bit-exact for future online play
- UI improved
- Prepared for compatibility for Online Multiplayer using original server, but not implemented yet
- Installable offline PWA

Pending

- online play (v3)
- Lua scripts and missions
- remaining parity gaps listed in [PLAN.md](PLAN.md)

## Improvements with respect to the original

Summary of [DONE-IMPROVEMENTS.md](DONE-IMPROVEMENTS.md) (changes beyond 1.0.3):

- Controls: weapon menu on Right Shift, keyboard cursor and camera scrolling, arrow-key menu navigation
- Discoverability: on-screen Weapons button, controls overlay (`?`), one-time hints
- Flow: next-team banner, turn pointer arrow, remembered setup, pause menu, quick game
- Touch: pinch zoom, scaled weapon menu, pause button
- Accessibility: UI scale, colorblind-safe team colors, tab keyboard navigation
- Gamepad: in-game controls and menu navigation

Details per change in [DONE-IMPROVEMENTS.md](DONE-IMPROVEMENTS.md).

## Privacy

All user game data is stored only in the browser on the user's computer (IndexedDB, localStorage as fallback). Nothing is uploaded to a game server; the app also works fully offline once installed.

Sentry is used for error reporting, but configured to not send or store user data: IP address and user info, cookies, HTTP headers and bodies, and URL query parameters are all disabled in the SDK (`src/main.ts`).

The only outbound request besides errors is an anonymous page-view counter on <https://entorb.net> (increments a number, sends nothing about the user).

## Code checks

Per-file and per-feature checks run via `scripts/run_checks.sh`, which calls each `scripts/chk_*.sh`:

- TypeScript type check (`tsc --noEmit`)
- Biome for formatting and linting
- Vitest unit and engine-parity tests
- Knip for dead code, unused exports and dependencies
- `pnpm audit` for vulnerable dependencies
- `prek` (pre-commit hooks) for file hygiene, Markdown, YAML, shell scripts and secret scanning
- [SonarCloud](https://sonarcloud.io/summary/overall?id=entorb_hedgewarsweb) for static code analysis

## Original source and assets

This repo contains no Hedgewars assets. Engine reference code and all assets (graphics, sounds, themes, maps) come from the original source release, which must be put in `original/` (gitignored):

```sh
curl -LO https://hedgewars.org/download/releases/hedgewars-src-1.0.3.tar.bz2
mkdir original
tar -xjf hedgewars-src-1.0.3.tar.bz2 -C original --strip-components=1
rm hedgewars-src-1.0.3.tar.bz2
pnpm install
```

Expected layout: `original/hedgewars/*.pas` (engine), `original/share/hedgewars/Data/` (assets). Dev server and build read assets from there or copy them into gitignored dirs (`public/data`, `public/icons`, `dist/`).

Pinned to 1.0.3: v3 online play needs the engine to match the official server version (protocol 59).

Hedgewars is GPLv2, assets are under various licenses, see `original/COPYING` and `original/CREDITS`.

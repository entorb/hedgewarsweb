# Hedgewars Web - Unofficial port

[![Lines of Code](https://sonarcloud.io/api/project_badges/measure?project=entorb_hedgewarsweb&metric=ncloc)](https://sonarcloud.io/summary/overall?id=entorb_hedgewarsweb)
[![Security issues](https://sonarcloud.io/api/project_badges/measure?project=entorb_hedgewarsweb&metric=software_quality_security_issues)](https://sonarcloud.io/summary/overall?id=entorb_hedgewarsweb)

Unofficial port of <https://hedgewars.org> / <https://github.com/hedgewars/hw> to web tech stack using Typescript and Phaser 4

Proof of concept

## Status

- Main game migrated
- prepared for compatibility for Online Multiplayer using original server

Summary of [DONE.md](DONE.md) (port of Hedgewars 1.0.3):

- Engine rewritten in TypeScript, no Phaser imports, deterministic; fixed-point math and RNG ported bit-exact for future online play
- Rendering with Phaser 4, menus as HTML overlays, settings and teams in IndexedDB, installable offline PWA
- Done: local hotseat and humans vs AI, all 1.0.3 weapons, generated and image maps, setup and editors, key binds, touch controls
- Open: online play (v3), Lua scripts and missions (postponed), remaining parity gaps listed in [PLAN.md](PLAN.md)

## Improvements with respect to the original

Summary of [DONE-IMPROVEMENTS.md](DONE-IMPROVEMENTS.md) (changes beyond 1.0.3):

- Controls: weapon menu on Right Shift, keyboard cursor and camera scrolling, arrow-key menu navigation
- Discoverability: on-screen Weapons button, controls overlay (`?`), one-time hints
- Flow: next-team banner, turn pointer arrow, remembered setup, pause menu, quick game
- Touch: pinch zoom, scaled weapon menu, pause button
- Accessibility: UI scale, colorblind-safe team colors, tab keyboard navigation
- Gamepad: in-game controls and menu navigation

Details per change in [DONE-IMPROVEMENTS.md](DONE-IMPROVEMENTS.md).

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

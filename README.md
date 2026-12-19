# Hedgewars Web - Unofficial port

[![Lines of Code](https://sonarcloud.io/api/project_badges/measure?project=entorb_hedgewarsweb&metric=ncloc)](https://sonarcloud.io/summary/overall?id=entorb_hedgewarsweb)
[![Security issues](https://sonarcloud.io/api/project_badges/measure?project=entorb_hedgewarsweb&metric=software_quality_security_issues)](https://sonarcloud.io/summary/overall?id=entorb_hedgewarsweb)

Unofficial port of [Hedgewars](https://hedgewars.org) / [github.com/hedgewars/hw](https://github.com/hedgewars/hw) to web tech stack using Typescript and Phaser 4

![hedgewars-promo](promo/hedgewars-promo.jpg)

## Status

- Main game migrated (see [DONE.md](DONE.md))
- Local hotseat and humans vs AI, all 1.0.3 weapons, generated and image maps, setup and editors, key binds, touch controls, gamepad
- 24 menu languages (original translations, gaps machine-translated)
- Engine rewritten in TypeScript, no Phaser imports, deterministic; fixed-point math and RNG ported bit-exact for future online play
- UI improved
- Installable offline PWA
- Engine checked turn by turn against the original 1.0.3 engine by replaying recorded games ([REFERENCE-ENGINE.md](REFERENCE-ENGINE.md))
- Online play (beta): lobby, rooms, chat and games against our own [game server](#game-server)

Pending

- online play: end-to-end and cross-browser checks, in-game chat, spectating
- Lua scripts and missions
- remaining parity gaps listed in [PLAN.md](PLAN.md)

## Improvements with respect to the original

Summary of [DONE-IMPROVEMENTS.md](DONE-IMPROVEMENTS.md) (changes beyond 1.0.3):

- Controls: weapon menu on Right Shift, keyboard cursor and camera scrolling, arrow-key menu navigation
- Discoverability: on-screen Weapons button, controls overlay (`?`), one-time hints
- Flow: next-team banner, arrows to off-screen hogs, remembered setup, pause menu, one New game wizard
- Touch: pinch zoom, scaled weapon menu, pause button, fuse timer popup
- Accessibility: UI scale, colorblind-safe team colors
- Gamepad: in-game controls and menu navigation
- Language: 24 menu languages, German voice pack, extra event quips in English and German, voice pack per menu language
- Online: human/computer toggle per team in the room, map preview for guests

Details per change in [DONE-IMPROVEMENTS.md](DONE-IMPROVEMENTS.md).

## Privacy

All user game data is stored only in the browser on the user's computer (IndexedDB, localStorage as fallback). Local games upload nothing; the app also works fully offline once installed.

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

Desync check against the original engine (replay of recorded games): [REFERENCE-ENGINE.md](REFERENCE-ENGINE.md).

## Game server

Online play uses the Hedgewars lobby and game server in [`server/`](server/) (Rust), running at `wss://entorb.net/be/hedgewars` on [Uberspace](https://uberspace.de). Build, deploy and options: [server/README.md](server/README.md).

- Source: `hedgewars-server` and `hedgewars-network-protocol` from Hedgewars 1.1.0 ([hedgewars/hw](https://github.com/hedgewars/hw), `rust/`), with the WebSocket support of [TheChosenOne1984/HedgewarsWeb](https://github.com/TheChosenOne1984/HedgewarsWeb), another web port of Hedgewars, so browsers connect without a bridge.
- Own changes: trusted-proxy address ranges (Uberspace's proxy), test and docs aligned with the current reconnect limit.
- Speaks the official protocol and serves protocol 59 (1.0.3, this port) and 60 (1.1.0) rooms. Only web clients can connect: Uberspace offers no public TCP port for desktop clients.
- Privacy: in online play, the nickname, chat and game moves go to this server, and it logs client IP addresses (bans and flood control work per address). Local games stay offline.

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

Pinned to 1.0.3: online play needs the engine to match the protocol version (59); the [game server](#game-server) also serves 1.1.0 (protocol 60) rooms, which this port cannot join.

Hedgewars (including the game server) is GPLv2, assets are under various licenses, see `original/COPYING` and `original/CREDITS`.

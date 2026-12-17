# Net (`src/net/`)

Lobby protocol + WebSocket client for v3 online play against our server (`server/`, proto 59).

## Rules

- Layer: imports only `src/data/` and itself (biome `noRestrictedImports`); only `ui/`/`scenes/` import `net/`.
- `protocol.ts` = codec only (port of the other project's `messages.ts`, text format from `server/hedgewars-network-protocol`). Config payloads (`CFG SCHEME/AMMO/…`) stay opaque `string[]`; interpretation belongs to room config (`data/netConfig.ts`, `ui/online/roomConfig.ts`).
- `client.ts` = connection state only; room/team/config logic subscribes to the `message` event.
- Golden vectors: `cd server && HW_GOLDEN_OUT=$PWD/../src/net/__tests__/protocol-golden.json cargo test -p hedgewars-network-protocol export_golden -- --ignored`. Their `PROTO 60` vector is just a number, not our version.
- Integration test needs `/tmp/hedgewarsweb/release/hedgewars-server` (`cd server && cargo build --release -p hedgewars-server --features ws-connections`), else skipped.

## Proto 59 vs 60 gotchas

- `ROOMS`/`ROOM ADD`/`ROOM UPD`: 9 fields per room for 59 (60 appends the room protocol): `ROOM_INFO_FIELDS`.
- No `TOKEN`/rejoin for 59 (server ignores tokens below 60); `NICK` without token.
- Nick in use: `NOTICE 0` (client stays in login, resend `NICK`), not `BYE`.
- Own client gets no `JOINING`: room entry = `JOINED` containing own nick. `PART` gets no reply.
- Server join limit per IP (`core/joins_monitor.rs`): < 3 joins / 30 s, < 4 / 60 s, < 6 / 10 min, else `BYE Reconnected too fast` (final, no retry). Backoff 5 s doubling to 120 s; tests run the server with `--reconnect-limit=off`.
- 59 config payloads (12c): ammo strings 4 × 59 chars, scheme without sentries column, no WFC mapgen, no preview scale (`original-1.1.0-rc2/frontend-qt6/net/ProtocolHarness.cpp`).
- Server never echoes own `CHAT`; own `REMOVE_TEAM`/`TEAM_COLOR`/`HH_NUM` are sent `but_self`: apply locally first (Qt does the same).
- Relay (`relay.ts`): engine letters `?CEiQqmHsbVvW~` stay local (`HWGame::ParseMessage`), one `EM` per frame; engine 'q' → `ROUNDFINISHED`. Team gone 'F' comes from the server as `EM` on leave: the client never builds it.

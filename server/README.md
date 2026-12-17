# Game server

Lobby and game server for online play (v3): the Rust `hedgewars-server` of Hedgewars 1.1.0
plus WebSocket support, so browsers connect directly (`wss://`). It speaks the official
Hedgewars protocol and serves protocol 59 (1.0.3, our web client) and 60 (1.1.0) rooms.

## Origin and credits

- `hedgewars-server`, `hedgewars-network-protocol`: Hedgewars project
  (<https://github.com/hedgewars/hw>, `rust/`), Andrey Korotaev and contributors, GPL-2.0.
- WebSocket listener (`src/server/websocket.rs`, feature `ws-connections`), trusted proxies,
  reconnect-limit options, no local admin for WebSocket clients: the Hedgewars Web fork
  (`HedgewarsWeb-other-project`, patch "server: WebSocket connections", commit `651be0fe9`).
  Their docs: `docs/web-port/DECISIONS.md` D23, D33, D34.
- Our changes: `--trusted-proxy` accepts CIDR ranges (U8 proxy connects from `fd75:6272:7370:a7::1`);
  reconnect-limit test, help text and README updated to upstream's eased limit;
  `chrono` bumped in `Cargo.lock` (rc2's 0.4.26 lacks `from_naive_utc_and_offset`).

## Build and test

    cd server
    cargo test --workspace --features hedgewars-server/ws-connections
    cargo build --release -p hedgewars-server --features ws-connections

Options: `hedgewars-server --help` and [hedgewars-server/README.md](hedgewars-server/README.md).

## Deploy (Uberspace U8)

U8: x86_64 Arch Linux with `cargo`, so the server is built on the host. No public TCP ports
(`uberspace port` does not exist), so only web clients can connect; the TCP listener stays internal.
The front proxy (Caddy) passes WebSockets, sets `X-Forwarded-For` and closes connections idle
for 3 min (the server pings every 15 s).

First time (on the host):

    mkdir -p ~/be/hedgewars
    # after the first scripts/deploy_server.sh:
    systemctl --user enable --now hedgewars-server
    uberspace web backend add /be/hedgewars port 9010

Updates: `scripts/deploy_server.sh` (rsync source, `cargo build`, restart).
Client URL: `wss://entorb.net/be/hedgewars`.
Logs: `journalctl --user -u hedgewars-server -f`. Check once that `client N (addr) added`
shows real client addresses, not the proxy's (else adjust `--trusted-proxy`).

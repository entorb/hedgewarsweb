#!/bin/sh
# Build and (re)start the game server on Uberspace U8 (x86_64, host has cargo).
# First-time setup: see server/README.md.
set -e
cd "$(dirname "$0")/.."
HOST=entorb8@mab.uberspace.de

echo "## Server source transfer"
rsync -rhvz --delete --no-perms --exclude target/ server/ "$HOST":be/hedgewars/src/

echo "## Build, install, restart"
ssh "$HOST" 'set -e
cd be/hedgewars/src
cargo build --release --locked -p hedgewars-server --features ws-connections
install -m 755 target/release/hedgewars-server ../hedgewars-server
cp hedgewars-server.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user restart hedgewars-server
systemctl --user --no-pager status hedgewars-server | head -5'

echo "## DONE"

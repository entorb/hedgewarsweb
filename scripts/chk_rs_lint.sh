#!/bin/sh
set -e
# shellcheck disable=SC1091
. "$(dirname "$0")/lib_rs.sh"
# no --fix: server is vendored upstream code, keep diff small for upstream syncs
# -D warnings also fails on rustc dead_code / unused lints
rs_check clippy "rustup component add clippy" cargo clippy --workspace --all-targets --features hedgewars-server/ws-connections --locked -- -D warnings

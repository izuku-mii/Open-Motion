#!/usr/bin/env bash
# Builds timeline-core to ../assets/timeline_core.wasm
# Needs: rustup target add wasm32-unknown-unknown   (wasm-opt is optional)
set -euo pipefail
cd "$(dirname "$0")"
cargo test
cargo build --release --target wasm32-unknown-unknown
OUT=target/wasm32-unknown-unknown/release/timeline_core.wasm
if command -v wasm-opt >/dev/null; then wasm-opt -O3 "$OUT" -o ../assets/timeline_core.wasm; else cp "$OUT" ../assets/timeline_core.wasm; fi
ls -l ../assets/timeline_core.wasm

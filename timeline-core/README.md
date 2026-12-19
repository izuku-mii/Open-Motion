# timeline-core

Kernel numerik timeline Open Motion: posisi klip/keyframe, ripple (auto layer offset), dan hitung fit Isi/Sesuai/Regangkan.

- `src/lib.rs` — versi Rust (C ABI untuk WebAssembly) + unit test `cargo test`.
- `../assets/timeline-core.js` — versi JS identik; di-inline di `index.html` sebagai `window.omsTimelineCore`.
- Jika `assets/timeline_core.wasm` ada dan lolos self-test terhadap versi JS, backend otomatis `wasm`. Jika tidak, JS dipakai (`omsTimelineCore.backend`).

Build WASM: `rustup target add wasm32-unknown-unknown && ./build.sh`.
Tes JS: `node test/core.test.js`.

Status: versi JS sudah dites di Chromium. Versi Rust ditulis tetapi **belum dikompilasi** (toolchain tidak tersedia saat dibuat). Jalankan `cargo test` dahulu.
Jaga kedua implementasi tetap sama saat mengubah rumus.

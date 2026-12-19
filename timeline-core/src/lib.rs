//! Open Motion timeline core.
//!
//! Pure numeric kernels used by the editor. They run on flat `f64` buffers so the
//! JS side only copies typed arrays in and out of WASM memory. The identical
//! JS implementation lives in `assets/timeline-core.js`; keep both in sync.
//!
//! Build: see `build.sh`. Native tests: `cargo test`.

use std::mem;
use std::slice;

/// Layers whose start is within this many seconds of a pivot still count as "after" it.
pub const EPS: f64 = 1e-3;

pub const FIT_FILL: u32 = 0; // "Isi"       – cover the frame, may overflow
pub const FIT_FIT: u32 = 1; // "Sesuai"    – contain inside the frame
pub const FIT_STRETCH: u32 = 2; // "Regangkan" – exactly the frame

/// Pixel position and width of every clip.
pub fn layout_clips(
    starts: &[f64],
    durs: &[f64],
    px: f64,
    pad: f64,
    min_w: f64,
    out_left: &mut [f64],
    out_w: &mut [f64],
) {
    let n = starts.len().min(durs.len()).min(out_left.len()).min(out_w.len());
    for i in 0..n {
        out_left[i] = pad + starts[i] * px;
        let w = durs[i] * px;
        out_w[i] = if w > min_w { w } else { min_w };
    }
}

/// Pixel position of every keyframe marker (`off` is the marker's half width, negative).
pub fn layout_keys(times: &[f64], px: f64, pad: f64, off: f64, out_left: &mut [f64]) {
    let n = times.len().min(out_left.len());
    for i in 0..n {
        out_left[i] = pad + times[i] * px + off;
    }
}

/// For each layer start, the total time shift caused by length changes ("ripple").
/// A change `(pivots[j], deltas[j])` moves every layer that starts at/after the pivot.
pub fn ripple_shifts(starts: &[f64], pivots: &[f64], deltas: &[f64], out: &mut [f64]) {
    let m = pivots.len().min(deltas.len());
    let n = starts.len().min(out.len());
    for i in 0..n {
        let mut shift = 0.0;
        for j in 0..m {
            if starts[i] >= pivots[j] - EPS {
                shift += deltas[j];
            }
        }
        out[i] = shift;
    }
}

/// Size of replacement media inside a frame. Returns `(w, h)`.
pub fn fit_rect(src_w: f64, src_h: f64, frame_w: f64, frame_h: f64, mode: u32) -> (f64, f64) {
    let valid = src_w > 0.0 && src_h > 0.0 && frame_w > 0.0 && frame_h > 0.0;
    if !valid || mode == FIT_STRETCH {
        return (frame_w, frame_h);
    }
    let a = src_w / src_h;
    let f = frame_w / frame_h;
    let wider = a > f;
    if mode == FIT_FIT {
        if wider { (frame_w, frame_w / a) } else { (frame_h * a, frame_h) }
    } else if wider {
        (frame_h * a, frame_h)
    } else {
        (frame_w, frame_w / a)
    }
}

// ----------------------------------------------------------------------------
// C ABI for WebAssembly. All pointers refer to f64 buffers from `tl_alloc`.
// ----------------------------------------------------------------------------

#[no_mangle]
pub extern "C" fn tl_version() -> u32 {
    1
}

#[no_mangle]
pub extern "C" fn tl_alloc(len: usize) -> *mut f64 {
    let mut v: Vec<f64> = Vec::with_capacity(len.max(1));
    let p = v.as_mut_ptr();
    mem::forget(v);
    p
}

/// # Safety
/// `ptr`/`len` must come from a previous `tl_alloc(len)` call.
#[no_mangle]
pub unsafe extern "C" fn tl_free(ptr: *mut f64, len: usize) {
    if !ptr.is_null() {
        drop(Vec::from_raw_parts(ptr, 0, len.max(1)));
    }
}

/// # Safety
/// All pointers must be valid `n`-element f64 buffers.
#[no_mangle]
pub unsafe extern "C" fn tl_layout_clips(
    starts: *const f64,
    durs: *const f64,
    n: usize,
    px: f64,
    pad: f64,
    min_w: f64,
    out_left: *mut f64,
    out_w: *mut f64,
) {
    layout_clips(
        slice::from_raw_parts(starts, n),
        slice::from_raw_parts(durs, n),
        px,
        pad,
        min_w,
        slice::from_raw_parts_mut(out_left, n),
        slice::from_raw_parts_mut(out_w, n),
    );
}

/// # Safety
/// All pointers must be valid `n`-element f64 buffers.
#[no_mangle]
pub unsafe extern "C" fn tl_layout_keys(times: *const f64, n: usize, px: f64, pad: f64, off: f64, out_left: *mut f64) {
    layout_keys(slice::from_raw_parts(times, n), px, pad, off, slice::from_raw_parts_mut(out_left, n));
}

/// # Safety
/// `starts`/`out` hold `n` values; `pivots`/`deltas` hold `m` values.
#[no_mangle]
pub unsafe extern "C" fn tl_ripple_shifts(
    starts: *const f64,
    n: usize,
    pivots: *const f64,
    deltas: *const f64,
    m: usize,
    out: *mut f64,
) {
    ripple_shifts(
        slice::from_raw_parts(starts, n),
        slice::from_raw_parts(pivots, m),
        slice::from_raw_parts(deltas, m),
        slice::from_raw_parts_mut(out, n),
    );
}

/// # Safety
/// `out` must hold at least 2 f64 values; receives `[w, h]`.
#[no_mangle]
pub unsafe extern "C" fn tl_fit_rect(src_w: f64, src_h: f64, frame_w: f64, frame_h: f64, mode: u32, out: *mut f64) {
    let (w, h) = fit_rect(src_w, src_h, frame_w, frame_h, mode);
    let o = slice::from_raw_parts_mut(out, 2);
    o[0] = w;
    o[1] = h;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clips_and_min_width() {
        let (mut l, mut w) = ([0.0; 2], [0.0; 2]);
        layout_clips(&[0.0, 2.0], &[0.1, 3.0], 55.0, 100.0, 22.0, &mut l, &mut w);
        assert_eq!(l, [100.0, 210.0]);
        assert_eq!(w, [22.0, 165.0]);
    }

    #[test]
    fn keys() {
        let mut o = [0.0; 2];
        layout_keys(&[0.0, 1.0], 10.0, 5.0, -3.0, &mut o);
        assert_eq!(o, [2.0, 12.0]);
    }

    #[test]
    fn ripple() {
        let mut o = [0.0; 4];
        ripple_shifts(&[0.0, 5.0, 5.0005, 9.0], &[5.0], &[2.0], &mut o);
        assert_eq!(o, [0.0, 2.0, 2.0, 2.0]);
        ripple_shifts(&[0.0, 5.0, 9.0], &[5.0, 9.0], &[2.0, -1.0], &mut o);
        assert_eq!(&o[..3], &[0.0, 2.0, 1.0]);
    }

    #[test]
    fn fit_modes() {
        // wide 2:1 media into a 100x100 frame
        assert_eq!(fit_rect(200.0, 100.0, 100.0, 100.0, FIT_FIT), (100.0, 50.0));
        assert_eq!(fit_rect(200.0, 100.0, 100.0, 100.0, FIT_FILL), (200.0, 100.0));
        assert_eq!(fit_rect(200.0, 100.0, 100.0, 100.0, FIT_STRETCH), (100.0, 100.0));
        // tall media
        assert_eq!(fit_rect(100.0, 200.0, 100.0, 100.0, FIT_FIT), (50.0, 100.0));
        assert_eq!(fit_rect(100.0, 200.0, 100.0, 100.0, FIT_FILL), (100.0, 200.0));
        // invalid source -> frame
        assert_eq!(fit_rect(0.0, 0.0, 80.0, 60.0, FIT_FIT), (80.0, 60.0));
    }
}

//! The slow pixel loops of PhotosAI, compiled to WebAssembly.
//!
//! JavaScript owns the photo and all decisions. It copies pixels into `reserve`d
//! memory, calls one function, and copies the result out (src/engine/engine.ts).
//! Every function here has a TypeScript twin that is used when a browser can't
//! run this file, and tests check that both give the same picture.
//! docs/RUST_GUIDE.md explains the code step by step.

#[cfg(not(target_feature = "simd128"))]
compile_error!("Build with `pnpm build:engine`: this needs wasm32 with SIMD");

mod denoise;
mod lut;
mod patches;
mod simd;

use std::cell::RefCell;
use std::slice::{from_raw_parts, from_raw_parts_mut};

thread_local! {
    /// The one block of memory shared with JavaScript. `u128` keeps it aligned to 16 bytes.
    static SHARED: RefCell<Vec<u128>> = const { RefCell::new(Vec::new()) };
}

/// Address of at least `bytes` bytes to put input and output in. Valid until the next call.
#[no_mangle]
pub extern "C" fn reserve(bytes: usize) -> *mut u8 {
    SHARED.with_borrow_mut(|shared| {
        let blocks = bytes.div_ceil(16);
        if shared.len() < blocks {
            // Not `resize`, which would copy contents nobody needs
            *shared = Vec::new();
            *shared = vec![0; blocks];
        }
        shared.as_mut_ptr().cast()
    })
}

/// Reduces noise in rows `from..to` of RGBA pixels. The other rows are only looked at.
///
/// # Safety
/// `src` must hold `width * height * 4` bytes and `out` `width * (to - from) * 4`, without overlap.
#[no_mangle]
pub unsafe extern "C" fn denoise(
    src: *const u8, width: usize, height: usize, from: usize, to: usize, strength: f32, out: *mut u8,
) {
    let src = from_raw_parts(src, width * height * 4);
    let out = from_raw_parts_mut(out, width * (to - from) * 4);
    denoise::denoise(src, width, height, from..to, strength, out);
}

/// Changes the colours of RGBA pixels with a 3D table of `size`³ colours.
///
/// # Safety
/// `pixels` must hold `pixel_bytes` bytes, `table` `size³ * 3 + 1` numbers and `domain` 6 numbers.
#[no_mangle]
pub unsafe extern "C" fn apply_lut(
    pixels: *mut u8, pixel_bytes: usize, table: *const f32, size: usize, domain: *const f32,
) {
    let pixels = from_raw_parts_mut(pixels, pixel_bytes);
    let table = from_raw_parts(table, size * size * size * 3 + 1);
    lut::apply(pixels, table, size, &*domain.cast());
}

/// One round of looking for better matches. Returns the new state of the random numbers.
///
/// # Safety
/// `image` must hold `w * h * 4` bytes and `valid` `w * h`; `active`, `sx`, `sy` and `cost` one value for each
/// of the `fw * fh` patches; `guide` `w * h * 4` numbers or be null.
#[no_mangle]
#[allow(clippy::too_many_arguments)]
pub unsafe extern "C" fn match_patches(
    image: *const u8, valid: *const u8, w: usize, h: usize, guide: *const f32, active: *const u8, sx: *mut i32,
    sy: *mut i32, cost: *mut f32, x0: usize, y0: usize, fw: usize, fh: usize, reach: i32, both_ways: bool, seed: u32,
) -> u32 {
    let picture = patches::Picture {
        image: from_raw_parts(image, w * h * 4),
        valid: from_raw_parts(valid, w * h),
        guide: (!guide.is_null()).then(|| from_raw_parts(guide, w * h * 4)),
        w,
        h,
    };
    let count = fw * fh;
    let mut matches = patches::Matches {
        active: from_raw_parts(active, count),
        sx: from_raw_parts_mut(sx, count),
        sy: from_raw_parts_mut(sy, count),
        cost: from_raw_parts_mut(cost, count),
        x0,
        y0,
        w: fw,
        h: fh,
    };
    let mut random = patches::Random(seed);
    patches::improve(&picture, &mut matches, reach, both_ways, &mut random);
    random.0
}

/// Adds up the matched patches, each times its trust. `sum` and `weight` must start at zero.
///
/// # Safety
/// As for `match_patches`; `trust` has one number per patch, and `sum` and `weight` cover `(fw + 6) * (fh + 6)`
/// pixels with 4 numbers and 1 number each.
#[no_mangle]
#[allow(clippy::too_many_arguments)]
pub unsafe extern "C" fn add_patches(
    image: *const u8, w: usize, h: usize, active: *const u8, sx: *const i32, sy: *const i32, trust: *const f64,
    fw: usize, fh: usize, sum: *mut f32, weight: *mut f32,
) {
    let count = fw * fh;
    let pixels = (fw + 2 * patches::R) * (fh + 2 * patches::R);
    patches::add(
        from_raw_parts(image, w * h * 4),
        w,
        &patches::Choices {
            active: from_raw_parts(active, count),
            sx: from_raw_parts(sx, count),
            sy: from_raw_parts(sy, count),
            trust: from_raw_parts(trust, count),
            w: fw,
        },
        from_raw_parts_mut(sum, pixels * 4),
        from_raw_parts_mut(weight, pixels),
    );
}

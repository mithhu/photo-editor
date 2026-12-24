//! Imported colour looks. A look is a cube of colours; each pixel falls between
//! eight of them and gets their blend. Twin of `applyLUT` in src/utils/lutApply.ts.

use crate::simd::load4;
use std::arch::wasm32::*;

/// Where a channel value falls in the cube: the steps below and above it, and how far it is between them
#[derive(Clone, Copy, Default)]
struct Position {
    low: usize,
    high: usize,
    between: f32,
}

/// A photo has only 256 values per channel, so their positions are worked out once.
fn positions(size: usize, stride: usize, min: f32, max: f32) -> [Position; 256] {
    let last = (size - 1) as f32;
    let mut all = [Position::default(); 256];
    for (value, position) in all.iter_mut().enumerate() {
        let exact = ((value as f32 / 255.0 - min) / (max - min) * last).clamp(0.0, last);
        let low = exact as usize;
        *position = Position { low: low * stride, high: (low + 1).min(size - 1) * stride, between: exact - low as f32 };
    }
    all
}

#[inline(always)]
fn blend(a: v128, b: v128, share: v128) -> v128 {
    f32x4_add(a, f32x4_mul(f32x4_sub(b, a), share))
}

/// `domain` is the lowest red, green and blue the look covers, then the highest.
pub fn apply(pixels: &mut [u8], table: &[f32], size: usize, domain: &[f32; 6]) {
    // Red changes fastest in .cube files, then green, then blue
    let red = positions(size, 3, domain[0], domain[3]);
    let green = positions(size, size * 3, domain[1], domain[4]);
    let blue = positions(size, size * size * 3, domain[2], domain[5]);
    let white = f32x4_splat(255.0);

    for pixel in pixels.chunks_exact_mut(4) {
        let (r, g, b) = (red[pixel[0] as usize], green[pixel[1] as usize], blue[pixel[2] as usize]);
        let (along_r, along_g, along_b) = (f32x4_splat(r.between), f32x4_splat(g.between), f32x4_splat(b.between));
        // Each load brings one colour: red, green, blue and a fourth number that is not used
        let edge = |rest: usize| blend(load4(table, rest + r.low), load4(table, rest + r.high), along_r);
        let near = blend(edge(b.low + g.low), edge(b.low + g.high), along_g);
        let far = blend(edge(b.high + g.low), edge(b.high + g.high), along_g);
        let colour = f32x4_mul(blend(near, far, along_b), white);
        // Turning into whole bytes also limits them to 0..255
        let rounded = i32x4_trunc_sat_f32x4(f32x4_floor(f32x4_add(colour, f32x4_splat(0.5))));
        let bytes = u8x16_narrow_i16x8(i16x8_narrow_i32x4(rounded, rounded), rounded);
        pixel[0] = u8x16_extract_lane::<0>(bytes);
        pixel[1] = u8x16_extract_lane::<1>(bytes);
        pixel[2] = u8x16_extract_lane::<2>(bytes);
    }
}

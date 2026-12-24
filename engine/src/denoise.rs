//! Noise reduction: every pixel becomes an average of its neighbours, in which
//! neighbours of a similar colour count most. Noise averages out, edges stay.
//! Twin of src/utils/denoisePixels.ts.

use crate::simd::load4;
use std::arch::wasm32::*;
use std::ops::Range;

/// Red, green, blue and alpha are kept apart, so four pixels of one channel can be loaded at once.
const CHANNELS: usize = 4;

/// The rows around the current one, as floats. Row y is at y modulo `count`, so moving down replaces one row only.
struct Rows {
    data: Vec<f32>,
    count: usize,
    stride: usize,
    radius: usize,
}

impl Rows {
    fn new(width: usize, radius: usize) -> Rows {
        let count = 2 * radius + 1;
        // Room for neighbours left and right, and for the last group of four
        let stride = width + 2 * radius + 3;
        Rows { data: vec![0.0; count * CHANNELS * stride], count, stride, radius }
    }

    /// Fills the slot of row `y`. Rows outside the photo are see-through, which gives them no weight.
    fn load(&mut self, y: isize, src: &[u8], width: usize, height: usize) {
        let start = y.rem_euclid(self.count as isize) as usize * CHANNELS * self.stride;
        let slot = &mut self.data[start..start + CHANNELS * self.stride];
        if y < 0 || y as usize >= height {
            slot.fill(0.0);
            return;
        }
        let row = &src[y as usize * width * 4..][..width * 4];
        for (channel, values) in slot.chunks_exact_mut(self.stride).enumerate() {
            for (value, pixel) in values[self.radius..].iter_mut().zip(row.chunks_exact(4)) {
                *value = f32::from(pixel[channel]);
            }
        }
    }

    /// Each channel of the `WIDE` pixels from column `x`, which counts from the left neighbours.
    /// The size is part of the type, so loads from it need no more bounds checks.
    #[inline(always)]
    fn window<const WIDE: usize>(&self, slot: usize, x: usize) -> [&[f32; WIDE]; CHANNELS] {
        let row = &self.data[slot * CHANNELS * self.stride + x..][..3 * self.stride + WIDE];
        [0, 1, 2, 3].map(|channel| row[channel * self.stride..][..WIDE].try_into().unwrap())
    }
}

pub fn denoise(src: &[u8], width: usize, height: usize, rows: Range<usize>, strength: f32, out: &mut [u8]) {
    // Three copies of the loop, each made for one radius. WIDE is what four pixels and their neighbours span.
    if strength < 0.3 {
        with_radius::<1, 6>(src, width, height, rows, strength, out);
    } else if strength < 0.7 {
        with_radius::<2, 8>(src, width, height, rows, strength, out);
    } else {
        with_radius::<3, 10>(src, width, height, rows, strength, out);
    }
}

fn with_radius<const RADIUS: usize, const WIDE: usize>(
    src: &[u8], width: usize, height: usize, rows: Range<usize>, strength: f32, out: &mut [u8],
) {
    let threshold = 20.0 + strength * 40.0;
    let mut near = Rows::new(width, RADIUS);
    let first = rows.start as isize;
    for y in first - RADIUS as isize..first + RADIUS as isize {
        near.load(y, src, width, height);
    }

    let limit = f32x4_splat(threshold);
    let per_step = f32x4_splat(1.0 / threshold);
    let one = f32x4_splat(1.0);
    let smooth = f32x4_splat(strength);
    let own = f32x4_splat(1.0 - strength);

    for (y, out_row) in rows.zip(out.chunks_exact_mut(width * 4)) {
        near.load((y + RADIUS) as isize, src, width, height);

        for (group, out_pixels) in out_row.chunks_mut(16).enumerate() {
            let x = group * 4;
            let [r, g, b, alpha] = near.window::<WIDE>(y % near.count, x).map(|channel| load4(channel, RADIUS));
            let mut sum = [f32x4_splat(0.0); 3];
            let mut total = f32x4_splat(0.0);

            for slot in 0..=2 * RADIUS {
                let window = near.window::<WIDE>(slot, x);
                for dx in 0..=2 * RADIUS {
                    let [nr, ng, nb, na] = window.map(|channel| load4(channel, dx));
                    let (dr, dg, db) = (f32x4_sub(nr, r), f32x4_sub(ng, g), f32x4_sub(nb, b));
                    let squares = f32x4_add(f32x4_add(f32x4_mul(dr, dr), f32x4_mul(dg, dg)), f32x4_mul(db, db));
                    let distance = f32x4_sqrt(squares);
                    // See-through pixels are stored as black and must not darken the edge of a cut-out.
                    let weight = f32x4_mul(f32x4_sub(one, f32x4_mul(distance, per_step)), na);
                    // Instead of an `if`: the comparison is all ones or all zeros in each lane
                    let weight = v128_and(weight, f32x4_lt(distance, limit));
                    sum[0] = f32x4_add(sum[0], f32x4_mul(nr, weight));
                    sum[1] = f32x4_add(sum[1], f32x4_mul(ng, weight));
                    sum[2] = f32x4_add(sum[2], f32x4_mul(nb, weight));
                    total = f32x4_add(total, weight);
                }
            }

            let mix = |before: v128, sum: v128| {
                let mixed = f32x4_add(f32x4_mul(before, own), f32x4_mul(f32x4_div(sum, total), smooth));
                u32x4_trunc_sat_f32x4(f32x4_nearest(mixed))
            };
            let (r, g, b, a) = (mix(r, sum[0]), mix(g, sum[1]), mix(b, sum[2]), u32x4_trunc_sat_f32x4(alpha));
            let rgba = v128_or(v128_or(r, u32x4_shl(g, 8)), v128_or(u32x4_shl(b, 16), u32x4_shl(a, 24)));
            let packed = [
                u32x4_extract_lane::<0>(rgba),
                u32x4_extract_lane::<1>(rgba),
                u32x4_extract_lane::<2>(rgba),
                u32x4_extract_lane::<3>(rgba),
            ];
            let before = &src[(y * width + x) * 4..];
            for ((pixel, value), before) in out_pixels.chunks_exact_mut(4).zip(packed).zip(before.chunks_exact(4)) {
                // A see-through pixel keeps its colour: the average would be 0 divided by 0
                pixel.copy_from_slice(
                    if before[3] == 0 { before.try_into().unwrap() } else { value.to_le_bytes() }.as_slice(),
                );
            }
        }
    }
}

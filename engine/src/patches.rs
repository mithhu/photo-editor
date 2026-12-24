//! The two slow loops of object removal: finding, for every patch around the hole,
//! the most similar patch elsewhere (PatchMatch), and adding the winners up.
//! Twin of `measure`, `search` and `vote` in src/utils/inpaint.ts. Numbers are `f64`
//! where JavaScript's are, so both give exactly the same picture.

use crate::simd::{load4, load_bytes, store4};
use std::arch::wasm32::*;

/// Patches reach this far from their middle pixel
pub const R: usize = 3;
const SIDE: usize = 2 * R + 1;
const GUIDE_WEIGHT: f64 = 1.0;

/// mulberry32: small, fast, and the same as in TypeScript
pub struct Random(pub u32);

impl Random {
    fn next(&mut self) -> f64 {
        self.0 = self.0.wrapping_add(0x6d2b_79f5);
        let a = self.0;
        let mut t = (a ^ (a >> 15)).wrapping_mul(1 | a);
        t = t.wrapping_add((t ^ (t >> 7)).wrapping_mul(61 | t)) ^ t;
        f64::from(t ^ (t >> 14)) / 4_294_967_296.0
    }

    /// Between -reach and reach
    fn offset(&mut self, reach: i32) -> i32 {
        // `floor(x + 0.5)` is how JavaScript rounds
        ((self.next() * 2.0 - 1.0) * f64::from(reach) + 0.5).floor() as i32
    }
}

pub struct Picture<'a> {
    pub image: &'a [u8],
    /// 1 where a whole patch around the pixel is known
    pub valid: &'a [u8],
    /// Smooth blend of the hole's surroundings, for the smallest sizes
    pub guide: Option<&'a [f32]>,
    pub w: usize,
    pub h: usize,
}

/// The best source found so far for each patch in a box around the hole
pub struct Matches<'a> {
    pub active: &'a [u8],
    pub sx: &'a mut [i32],
    pub sy: &'a mut [i32],
    pub cost: &'a mut [f32],
    pub x0: usize,
    pub y0: usize,
    pub w: usize,
    pub h: usize,
}

/// Sum of squared differences of 16 bytes
#[inline(always)]
fn squares(a: v128, b: v128) -> v128 {
    let d = v128_or(u8x16_sub_sat(a, b), u8x16_sub_sat(b, a));
    let (low, high) = (u16x8_extend_low_u8x16(d), u16x8_extend_high_u8x16(d));
    i32x4_add(i32x4_dot_i16x8(low, low), i32x4_dot_i16x8(high, high))
}

impl Picture<'_> {
    /// Squared difference of the patches around two pixels; gives up once it reaches `limit`.
    #[inline(always)]
    fn difference(&self, a: usize, b: usize, limit: f64) -> f64 {
        let row = self.w * 4;
        let corner = R * row + R * 4;
        let (mut a, mut b) = (a * 4 - corner, b * 4 - corner);
        // A row is 28 bytes: 16, then the last 16 without the 4 that were counted already
        let new = i32x4(0, -1, -1, -1);
        let mut sum = 0;
        for _ in 0..SIDE {
            let left = squares(load_bytes(self.image, a), load_bytes(self.image, b));
            let right =
                squares(v128_and(load_bytes(self.image, a + 12), new), v128_and(load_bytes(self.image, b + 12), new));
            let both = i32x4_add(left, right);
            let half = i32x4_add(both, i32x4_shuffle::<2, 3, 0, 1>(both, both));
            sum += i32x4_extract_lane::<0>(half) + i32x4_extract_lane::<1>(half);
            if f64::from(sum) >= limit {
                break;
            }
            a += row;
            b += row;
        }
        f64::from(sum)
    }

    /// Price for a source whose colour is unlike the guide
    #[inline(always)]
    fn guide_cost(&self, target: usize, source: usize) -> f64 {
        let Some(guide) = self.guide else { return 0.0 };
        let mut sum = 0.0;
        for c in 0..3 {
            let d = f64::from(self.image[source * 4 + c]) - f64::from(guide[target * 4 + c]);
            sum += d * d;
        }
        sum * (SIDE * SIDE) as f64 * GUIDE_WEIGHT
    }
}

/// The filled pixels changed since the last round, so all costs are out of date.
fn measure(picture: &Picture, matches: &mut Matches) {
    for y in 0..matches.h {
        for x in 0..matches.w {
            let i = y * matches.w + x;
            if matches.active[i] == 0 {
                continue;
            }
            let target = (y + matches.y0) * picture.w + x + matches.x0;
            let source = matches.sy[i] as usize * picture.w + matches.sx[i] as usize;
            let cost = picture.difference(target, source, f64::INFINITY) as f32;
            matches.cost[i] = (f64::from(cost) + picture.guide_cost(target, source)) as f32;
        }
    }
}

struct Best {
    x: i32,
    y: i32,
    cost: f64,
}

impl Best {
    #[inline(always)]
    fn attempt(&mut self, picture: &Picture, target: usize, x: i32, y: i32) {
        let (edge, w, h) = (R as i32, picture.w as i32, picture.h as i32);
        if x < edge || y < edge || x >= w - edge || y >= h - edge || (x == self.x && y == self.y) {
            return;
        }
        let source = y as usize * picture.w + x as usize;
        if picture.valid[source] == 0 {
            return;
        }
        let cost = picture.difference(target, source, self.cost) + picture.guide_cost(target, source);
        if cost < self.cost {
            *self = Best { x, y, cost };
        }
    }
}

/// One pass: try the neighbours' matches, then random ones ever closer to the best.
fn search(picture: &Picture, matches: &mut Matches, reverse: bool, reach: i32, random: &mut Random) {
    let (w, total) = (matches.w, matches.w * matches.h);
    for k in 0..total {
        let i = if reverse { total - 1 - k } else { k };
        if matches.active[i] == 0 {
            continue;
        }
        let (fx, fy) = (i % w, i / w);
        let target = (fy + matches.y0) * picture.w + fx + matches.x0;
        let mut best = Best { x: matches.sx[i], y: matches.sy[i], cost: f64::from(matches.cost[i]) };

        // The neighbours that this pass has just been to
        let (step, beside, above) = if reverse {
            (-1, (fx + 1 < w).then_some(i + 1), (fy + 1 < matches.h).then_some(i + w))
        } else {
            (1, (fx > 0).then(|| i - 1), (fy > 0).then(|| i - w))
        };
        if let Some(n) = beside.filter(|&n| matches.active[n] != 0) {
            best.attempt(picture, target, matches.sx[n] + step, matches.sy[n]);
        }
        if let Some(n) = above.filter(|&n| matches.active[n] != 0) {
            best.attempt(picture, target, matches.sx[n], matches.sy[n] + step);
        }
        let mut reach = reach;
        while reach >= 1 {
            let (x, y) = (best.x + random.offset(reach), best.y + random.offset(reach));
            best.attempt(picture, target, x, y);
            reach >>= 1;
        }
        matches.sx[i] = best.x;
        matches.sy[i] = best.y;
        matches.cost[i] = best.cost as f32;
    }
}

pub fn improve(picture: &Picture, matches: &mut Matches, reach: i32, both_ways: bool, random: &mut Random) {
    measure(picture, matches);
    search(picture, matches, false, reach, random);
    if both_ways {
        search(picture, matches, true, reach, random);
    }
}

/// The source chosen for each patch, and how much to rely on it
pub struct Choices<'a> {
    pub active: &'a [u8],
    pub sx: &'a [i32],
    pub sy: &'a [i32],
    pub trust: &'a [f64],
    pub w: usize,
}

/// `sum + pixel * trust` for four channels, worked out in f64 and rounded once, like JavaScript does
#[inline(always)]
fn add_pixel(sum: v128, pixel: &[u8], trust: v128) -> v128 {
    let values = i32x4(pixel[0].into(), pixel[1].into(), pixel[2].into(), pixel[3].into());
    let high = |v: v128| i64x2_shuffle::<1, 1>(v, v);
    let low = f64x2_add(f64x2_promote_low_f32x4(sum), f64x2_mul(f64x2_convert_low_i32x4(values), trust));
    let top = f64x2_add(f64x2_promote_low_f32x4(high(sum)), f64x2_mul(f64x2_convert_low_i32x4(high(values)), trust));
    i64x2_shuffle::<0, 2>(f32x4_demote_f64x2_zero(low), f32x4_demote_f64x2_zero(top))
}

pub fn add(image: &[u8], w: usize, choices: &Choices, sum: &mut [f32], weight: &mut [f32]) {
    let out_w = choices.w + 2 * R;
    for (i, _) in choices.active.iter().enumerate().filter(|(_, &active)| active != 0) {
        let trust = choices.trust[i];
        let trust2 = f64x2_splat(trust);
        let (x, y) = (i % choices.w, i / choices.w);
        for dy in 0..SIDE {
            let from = ((choices.sy[i] as usize - R + dy) * w + choices.sx[i] as usize - R) * 4;
            let to = (y + dy) * out_w + x;
            let pixels = &image[from..from + SIDE * 4];
            let sums = &mut sum[to * 4..(to + SIDE) * 4];
            for (dx, pixel) in pixels.chunks_exact(4).enumerate() {
                let added = add_pixel(load4(sums, dx * 4), pixel, trust2);
                store4(sums, dx * 4, added);
            }
            for value in &mut weight[to..to + SIDE] {
                *value = (f64::from(*value) + trust) as f32;
            }
        }
    }
}

//! Loading and saving four values at once. The slices keep the bounds checks, so none of this needs `unsafe`.

use std::arch::wasm32::*;

#[inline(always)]
pub fn load4(from: &[f32], i: usize) -> v128 {
    let v: &[f32; 4] = from[i..i + 4].try_into().unwrap();
    f32x4(v[0], v[1], v[2], v[3])
}

#[inline(always)]
pub fn store4(to: &mut [f32], i: usize, v: v128) {
    let to: &mut [f32; 4] = (&mut to[i..i + 4]).try_into().unwrap();
    *to = [
        f32x4_extract_lane::<0>(v),
        f32x4_extract_lane::<1>(v),
        f32x4_extract_lane::<2>(v),
        f32x4_extract_lane::<3>(v),
    ];
}

#[inline(always)]
pub fn load_bytes(from: &[u8], i: usize) -> v128 {
    let bytes: [u8; 16] = from[i..i + 16].try_into().unwrap();
    let v = u128::from_le_bytes(bytes);
    u64x2(v as u64, (v >> 64) as u64)
}

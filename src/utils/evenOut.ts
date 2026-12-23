/**
 * Hides tone steps in a filled area. Pieces copied from different parts of a sky
 * or wall each keep their own brightness, so they meet in a faint line. This
 * finds the smooth correction that makes the fill's local contrast match its
 * sources, and is zero at the edge of the area (screened Poisson blending).
 */

/** Pixels over which a mismatch fades; keeps a strong edge from tinting the whole fill */
const REACH = 80
const CYCLES = 5

interface Grid {
  w: number
  h: number
  inside: Uint8Array
  /** Correction, and what its Laplacian should be */
  u: Float32Array
  f: Float32Array
  screen: number
}

function relax(g: Grid, sweeps: number): void {
  const { w, h, inside, u, f } = g
  const scale = 1 / (4 + g.screen)
  for (let s = 0; s < sweeps * 2; s++) {
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1 + ((y + s) & 1), i = y * w + x; x < w - 1; x += 2, i += 2) {
        if (inside[i]) u[i] = (u[i - 1] + u[i + 1] + u[i - w] + u[i + w] - f[i]) * scale
      }
    }
  }
}

function coarser(g: Grid): Grid {
  const w = (g.w >> 1) + 1, h = (g.h >> 1) + 1
  const inside = new Uint8Array(w * h)
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * 2 * g.w + x * 2
      if (x * 2 + 1 < g.w && y * 2 + 1 < g.h) inside[y * w + x] = g.inside[i] & g.inside[i + 1] & g.inside[i + g.w] & g.inside[i + g.w + 1]
    }
  }
  return { w, h, inside, u: new Float32Array(w * h), f: new Float32Array(w * h), screen: g.screen * 4 }
}

function cycle(grids: Grid[], n: number): void {
  const g = grids[n]
  const below = grids[n + 1]
  if (!below) {
    relax(g, 20)
    return
  }
  relax(g, 2)
  below.u.fill(0)
  below.f.fill(0)
  for (let y = 1; y < g.h - 1; y++) {
    for (let x = 1; x < g.w - 1; x++) {
      const i = y * g.w + x
      if (!g.inside[i]) continue
      const { u } = g
      below.f[(y >> 1) * below.w + (x >> 1)] += g.f[i] + (4 + g.screen) * u[i] - u[i - 1] - u[i + 1] - u[i - g.w] - u[i + g.w]
    }
  }
  cycle(grids, n + 1)
  for (let y = 1; y < g.h - 1; y++) {
    for (let x = 1; x < g.w - 1; x++) {
      const i = y * g.w + x
      if (g.inside[i]) g.u[i] += below.u[(y >> 1) * below.w + (x >> 1)]
    }
  }
  relax(g, 2)
}

/**
 * Correction for one colour channel. `dx[i]` is the wanted difference between
 * pixel i + 1 and i, `dy[i]` between the pixel below and i. The outermost pixels
 * must not be inside.
 */
export function evenOut(values: Float32Array, dx: Float32Array, dy: Float32Array, inside: Uint8Array, w: number, h: number): Float32Array {
  const f = new Float32Array(w * h)
  for (let i = 0; i < f.length; i++) {
    if (!inside[i]) continue
    f[i] = (dx[i] - (values[i + 1] - values[i])) - (dx[i - 1] - (values[i] - values[i - 1]))
      + (dy[i] - (values[i + w] - values[i])) - (dy[i - w] - (values[i] - values[i - w]))
  }
  const grids: Grid[] = [{ w, h, inside, u: new Float32Array(w * h), f, screen: 1 / (REACH * REACH) }]
  while (Math.min(grids[grids.length - 1].w, grids[grids.length - 1].h) > 8) grids.push(coarser(grids[grids.length - 1]))
  for (let k = 0; k < CYCLES; k++) cycle(grids, 0)
  return grids[0].u
}

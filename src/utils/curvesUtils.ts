/** Lookup table for a tone curve: smooth through the points, flat before the first and after the last. */
export function buildCurveLUT(points: [number, number][]): Uint8Array {
  if (!points || points.length < 2) {
    const lut = new Uint8Array(256)
    for (let i = 0; i < 256; i++) lut[i] = i
    return lut
  }
  const sorted = [...points].sort((a, b) => a[0] - b[0])
  const xs: number[] = sorted.map(p => p[0])
  const ys: number[] = sorted.map(p => p[1])
  const n: number = xs.length
  if (n === 2) {
    const lut = new Uint8Array(256)
    for (let i = 0; i < 256; i++) {
      const t = Math.min(xs[1], Math.max(xs[0], i / 255))
      const v = ys[0] + (ys[1] - ys[0]) * ((t - xs[0]) / (xs[1] - xs[0] || 1))
      lut[i] = Math.min(255, Math.max(0, Math.round(v * 255)))
    }
    return lut
  }
  const h: number[] = [], delta: number[] = [], m: number[] = []
  for (let i = 0; i < n - 1; i++) { h.push(xs[i + 1] - xs[i]); delta.push((ys[i + 1] - ys[i]) / (h[i] || 1)) }
  m.push(delta[0])
  for (let i = 1; i < n - 1; i++) {
    if (delta[i - 1] * delta[i] <= 0) m.push(0)
    else { const avg = (delta[i - 1] + delta[i]) / 2; m.push(avg) }
  }
  m.push(delta[n - 2])
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(delta[i]) < 1e-6) { m[i] = 0; m[i + 1] = 0 }
    else {
      const a = m[i] / delta[i], b = m[i + 1] / delta[i]
      const s = a * a + b * b
      if (s > 9) { const tau = 3 / Math.sqrt(s); m[i] = tau * a * delta[i]; m[i + 1] = tau * b * delta[i] }
    }
  }
  const lut = new Uint8Array(256)
  for (let px = 0; px < 256; px++) {
    const t = Math.min(xs[n - 1], Math.max(xs[0], px / 255))
    let seg: number = n - 2
    for (let i = 0; i < n - 1; i++) { if (t < xs[i + 1]) { seg = i; break } }
    const dx: number = xs[seg + 1] - xs[seg] || 1
    const tt: number = (t - xs[seg]) / dx
    const a: number = (2 * tt * tt * tt - 3 * tt * tt + 1) * ys[seg]
    const b2: number = (tt * tt * tt - 2 * tt * tt + tt) * dx * m[seg]
    const cc: number = (-2 * tt * tt * tt + 3 * tt * tt) * ys[seg + 1]
    const d: number = (tt * tt * tt - tt * tt) * dx * m[seg + 1]
    lut[px] = Math.min(255, Math.max(0, Math.round((a + b2 + cc + d) * 255)))
  }
  return lut
}

/** Move one point, keeping it between its neighbours so the points never swap places */
export function nudgePoint(points: [number, number][], index: number, dx: number, dy: number): [number, number][] {
  const min = points[index - 1]?.[0] ?? 0
  const max = points[index + 1]?.[0] ?? 1
  return points.map(([x, y], i): [number, number] =>
    i === index ? [Math.min(max, Math.max(min, x + dx)), Math.min(1, Math.max(0, y + dy))] : [x, y]
  )
}

/** Add a point halfway along the widest gap, on the straight line between its neighbours */
export function addPointInWidestGap(points: [number, number][]): [number, number][] {
  let at = 1
  for (let i = 2; i < points.length; i++) {
    if (points[i][0] - points[i - 1][0] > points[at][0] - points[at - 1][0]) at = i
  }
  const [a, b] = [points[at - 1], points[at]]
  return [...points.slice(0, at), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], ...points.slice(at)]
}

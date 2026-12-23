export function buildCurveLUT(points: [number, number][]): Uint8Array {
  const sorted: [number, number][] = [...points].sort((a, b) => a[0] - b[0])
  const lut = new Uint8Array(256)

  if (sorted.length < 2) {
    for (let i = 0; i < 256; i++) lut[i] = i
    return lut
  }

  for (let i = 0; i < 256; i++) {
    const x: number = i / 255
    let j: number = 0
    while (j < sorted.length - 1 && sorted[j + 1][0] < x) j++

    if (j >= sorted.length - 1) {
      lut[i] = Math.round(sorted[sorted.length - 1][1] * 255)
    } else {
      const [x0, y0] = sorted[j]
      const [x1, y1] = sorted[j + 1]
      const t: number = x1 === x0 ? 0 : (x - x0) / (x1 - x0)
      const st: number = t * t * (3 - 2 * t)
      const y: number = y0 + (y1 - y0) * st
      lut[i] = Math.round(Math.max(0, Math.min(1, y)) * 255)
    }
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

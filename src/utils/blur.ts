/**
 * Separable box blur using a running sum, so cost does not depend on the radius.
 * Colours are weighted by alpha: erased areas must not bleed black into the photo.
 */
export function boxBlur(data: Uint8ClampedArray, w: number, h: number, radius: number): void {
  const pass = (count: number, length: number, start: (i: number) => number, stride: number): void => {
    const line = new Float32Array(length * 4)
    const sum = new Float64Array(4)
    for (let i = 0; i < count; i++) {
      const s = start(i)
      for (let j = 0; j < length; j++) {
        const alpha = data[s + j * stride + 3]
        for (let c = 0; c < 3; c++) line[j * 4 + c] = data[s + j * stride + c] * alpha
        line[j * 4 + 3] = alpha
      }
      let n = Math.min(radius, length)
      sum.fill(0)
      for (let j = 0; j < n; j++) for (let c = 0; c < 4; c++) sum[c] += line[j * 4 + c]
      for (let j = 0; j < length; j++) {
        const enter = j + radius, leave = j - radius - 1
        if (enter < length) { for (let c = 0; c < 4; c++) sum[c] += line[enter * 4 + c]; n++ }
        if (leave >= 0) { for (let c = 0; c < 4; c++) sum[c] -= line[leave * 4 + c]; n-- }
        for (let c = 0; c < 3; c++) data[s + j * stride + c] = sum[3] > 0 ? sum[c] / sum[3] : 0
        data[s + j * stride + 3] = sum[3] / n
      }
    }
  }
  pass(h, w, (y) => y * w * 4, 4)
  pass(w, h, (x) => x * 4, w * 4)
}

/** Box radius and repeats that come closest to a Gaussian blur of `sigma` pixels */
export function boxesForGaussian(sigma: number): { radius: number; passes: number } {
  const radius = Math.max(1, Math.round((Math.floor(sigma * 1.88 + 0.5) - 1) / 2))
  const variance = (radius * (radius + 1)) / 3
  return { radius, passes: Math.min(3, Math.max(1, Math.round((sigma * sigma) / variance))) }
}

/** Blurred copy of a canvas. Safari has no `ctx.filter`, so it gets an equivalent blur. */
export function blurCanvas(source: HTMLCanvasElement | OffscreenCanvas, sigma: number): OffscreenCanvas {
  const { width, height } = source
  const out = new OffscreenCanvas(width, height)
  const ctx = out.getContext('2d', { willReadFrequently: true })!
  if (typeof ctx.filter === 'string') {
    ctx.filter = `blur(${sigma}px)`
    ctx.drawImage(source, 0, 0)
    ctx.filter = 'none'
    return out
  }
  ctx.drawImage(source, 0, 0)
  const image = ctx.getImageData(0, 0, width, height)
  const { radius, passes } = boxesForGaussian(sigma)
  for (let i = 0; i < passes; i++) boxBlur(image.data, width, height, radius)
  ctx.putImageData(image, 0, 0)
  return out
}

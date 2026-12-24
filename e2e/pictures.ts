import { readFile } from 'node:fs/promises'
import { expect, type Download, type Page } from '@playwright/test'
import type { Rgba } from './photos'

export interface Picture {
  width: number
  height: number
  /** RGBA, row by row */
  data: Buffer
}

/** Real pixels of an image file, decoded by the browser */
export async function decode(page: Page, file: Buffer, mimeType: string): Promise<Picture> {
  const { width, height, pixels } = await page.evaluate(async (src) => {
    const img = new Image()
    img.src = src
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('No canvas')
    ctx.drawImage(img, 0, 0)
    const bytes = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    const parts: string[] = []
    // String.fromCharCode takes a limited number of arguments
    for (let i = 0; i < bytes.length; i += 30_000) parts.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 30_000))))
    return { width: canvas.width, height: canvas.height, pixels: parts }
  }, `data:${mimeType};base64,${file.toString('base64')}`)
  return { width, height, data: Buffer.concat(pixels.map((part) => Buffer.from(part, 'base64'))) }
}

export async function decodeDownload(page: Page, download: Download): Promise<Picture> {
  const type = download.suggestedFilename().endsWith('.jpg') ? 'image/jpeg' : 'image/png'
  return decode(page, await readFile(await download.path()), type)
}

/** Average colour around a point given in fractions of the picture */
export function colorAt({ width, height, data }: Picture, fx: number, fy: number, radius = 3): number[] {
  const cx = Math.min(width - 1 - radius, Math.max(radius, Math.floor(fx * width)))
  const cy = Math.min(height - 1 - radius, Math.max(radius, Math.floor(fy * height)))
  const sum = [0, 0, 0, 0]
  for (let y = cy - radius; y <= cy + radius; y++) {
    for (let x = cx - radius; x <= cx + radius; x++) {
      for (let c = 0; c < 4; c++) sum[c] += data[(y * width + x) * 4 + c]
    }
  }
  return sum.map((v) => v / (2 * radius + 1) ** 2)
}

export function colorDistance(a: readonly number[], b: readonly number[]): number {
  return Math.max(...a.map((v, i) => Math.abs(v - b[i])))
}

export function expectColor(picture: Picture, fx: number, fy: number, color: Rgba, tolerance = 3): void {
  const actual = colorAt(picture, fx, fy)
  expect(colorDistance(actual, color), `colour at ${fx}, ${fy} is ${actual.map(Math.round)}, expected ${color}`).toBeLessThanOrEqual(tolerance)
}

export function brightness(picture: Picture, fx: number, fy: number, radius?: number): number {
  const [r, g, b] = colorAt(picture, fx, fy, radius)
  return (r + g + b) / 3
}

/** Checks that two pictures of the same thing look alike, even when one is a smaller preview */
export function expectSameLook(actual: Picture, expected: Picture, tolerance = 4): void {
  const radius = ({ width }: Picture): number => Math.round(width / 300)
  let points = 0
  const different: string[] = []
  // Starts inside the rounded corners of the preview
  for (let fy = 0.035; fy < 1; fy += 0.07) {
    for (let fx = 0.035; fx < 1; fx += 0.07) {
      points++
      const [a, b] = [colorAt(actual, fx, fy, radius(actual)), colorAt(expected, fx, fy, radius(expected))]
      if (colorDistance(a, b) > tolerance) different.push(`${fx.toFixed(2)}, ${fy.toFixed(2)}: ${a.map(Math.round)} instead of ${b.map(Math.round)}`)
    }
  }
  // A few points can sit on an edge, where scaling alone changes the colour
  expect(different.length, `different colours at\n${different.join('\n')}`).toBeLessThanOrEqual(points * 0.03)
}

/** Width and height of the white shape around the centre */
export function centreShapeSize({ width, height, data }: Picture): { width: number; height: number } {
  const isWhite = (x: number, y: number): boolean => [0, 1, 2].every((c) => data[(y * width + x) * 4 + c] > 235)
  const [cx, cy] = [Math.floor(width / 2), Math.floor(height / 2)]
  let [left, right, top, bottom] = [cx, cx, cy, cy]
  while (left > 0 && isWhite(left - 1, cy)) left--
  while (right < width - 1 && isWhite(right + 1, cy)) right++
  while (top > 0 && isWhite(cx, top - 1)) top--
  while (bottom < height - 1 && isWhite(cx, bottom + 1)) bottom++
  return { width: right - left + 1, height: bottom - top + 1 }
}

/** Average difference between neighbouring pixels */
export function grain({ width, height, data }: Picture): number {
  let sum = 0
  for (let y = 0; y < height; y++) for (let x = 1; x < width; x++) sum += Math.abs(data[(y * width + x) * 4 + 1] - data[(y * width + x - 1) * 4 + 1])
  return sum / ((width - 1) * height)
}

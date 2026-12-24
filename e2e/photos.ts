import { randomBytes } from 'node:crypto'
import { crc32, deflateSync } from 'node:zlib'

export type Rgba = readonly [r: number, g: number, b: number, a: number]

export interface PhotoFile {
  name: string
  mimeType: string
  buffer: Buffer
}

export const RED: Rgba = [180, 60, 60, 255]
export const GREEN: Rgba = [60, 150, 80, 255]
export const BLUE: Rgba = [60, 90, 180, 255]
export const SAND: Rgba = [190, 170, 110, 255]
export const WHITE: Rgba = [255, 255, 255, 255]
export const DARK: Rgba = [30, 30, 30, 255]
const CLEAR: Rgba = [0, 0, 0, 0]

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const checksum = Buffer.alloc(4)
  checksum.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, checksum])
}

/** `rows`: every row's pixels, each row starting with a zero byte */
function encodePng(width: number, height: number, channels: 3 | 4, rows: Buffer): Buffer {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, channels === 4 ? 6 : 2, 0, 0, 0], 8)
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 1 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

export function makePhoto(name: string, width: number, height: number, colorAt: (x: number, y: number) => Rgba): PhotoFile {
  const stride = width * 4 + 1
  const rows = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) rows.set(colorAt(x, y), y * stride + 1 + x * 4)
  }
  return { name, mimeType: 'image/png', buffer: encodePng(width, height, 4, rows) }
}

export function plainPhoto(name: string, width: number, height: number, color: Rgba): PhotoFile {
  return makePhoto(name, width, height, () => color)
}

/** Centre of the blemish in `testPhoto`, as fractions of the photo */
export const BLEMISH = { x: 0.8, y: 0.25 }
export const CIRCLE_DIAMETER = 300

/** 1200 × 800: a colour in each corner, a white circle in the middle and a dark blemish on the green */
export function testPhoto(): PhotoFile {
  return makePhoto('photo.png', 1200, 800, (x, y) => {
    if (Math.hypot(x + 0.5 - 600, y + 0.5 - 400) < CIRCLE_DIAMETER / 2) return WHITE
    if (Math.abs(x - BLEMISH.x * 1200) < 15 && Math.abs(y - BLEMISH.y * 800) < 15) return DARK
    if (y < 400) return x < 600 ? RED : GREEN
    return x < 600 ? BLUE : SAND
  })
}

/** 600 × 400: left half see-through, right half red */
export function transparentPhoto(): PhotoFile {
  return makePhoto('sticker.png', 600, 400, (x) => (x < 300 ? CLEAR : RED))
}

/** 2400 × 1600 of noise, which barely compresses: several MB, like a real photo */
export function largePhoto(): PhotoFile {
  const [width, height] = [2400, 1600]
  const stride = width * 3 + 1
  const rows = randomBytes(stride * height)
  for (let y = 0; y < height; y++) {
    const start = y * stride
    // Dark on the left, bright on the right, so edits and position show up in averages
    for (let x = 0; x < width; x++) {
      const base = x < width / 2 ? 50 : 120
      for (let i = start + 1 + x * 3, end = i + 3; i < end; i++) rows[i] = base + (rows[i] & 63)
    }
    rows[start] = 0
  }
  return { name: 'large.png', mimeType: 'image/png', buffer: encodePng(width, height, 3, rows) }
}

/** 900 × 600 with every brightness, much colour and no grain: nothing to fix */
export function scenePhoto(): PhotoFile {
  return makePhoto('scene.png', 900, 600, (x, y) => {
    if (x < 60) return DARK
    if (x > 780) return [238, 236, 230, 255]
    const v = 45 + (x / 900) * 180
    return y < 300 ? [Math.min(255, v + 40), v * 0.8, v * 0.35, 255] : [v * 0.4, v * 0.9, Math.min(255, v + 40), 255]
  })
}

/** 900 × 600, badly underexposed, with the grain of a phone at night */
export function darkPhoto(): PhotoFile {
  let a = 1
  const next = (): number => (a = (Math.imul(a, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff
  return makePhoto('dark.png', 900, 600, (x, y) => {
    const v = 12 + (x / 900) * 55 + (y < 300 ? 10 : 0)
    const speck = (): number => (next() - 0.5) * 30
    return [v + 10 + speck(), v + speck(), v - 6 + speck(), 255].map((c) => Math.max(0, Math.min(255, Math.round(c)))) as unknown as Rgba
  })
}

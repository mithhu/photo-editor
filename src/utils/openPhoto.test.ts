import { describe, expect, it } from 'vitest'
import { fitPhoto, photoFamily } from './openPhoto'

const bytes = (text: string): Uint8Array => Uint8Array.from(text, (c) => c.charCodeAt(0))
const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1])

describe('photoFamily', () => {
  it('recognises HEIC by content, type or name', () => {
    expect(photoFamily('', 'photo', bytes('\0\0\0\x18ftypheic'))).toBe('heic')
    expect(photoFamily('image/jpeg', 'renamed.jpg', bytes('\0\0\0\x18ftypmif1'))).toBe('heic')
    expect(photoFamily('image/heif', 'a', jpeg)).toBe('heic')
    expect(photoFamily('', 'IMG_1.HEIC', new Uint8Array())).toBe('heic')
  })

  it('tells other images from other files', () => {
    expect(photoFamily('image/jpeg', 'a.jpg', jpeg)).toBe('image')
    expect(photoFamily('image/avif', 'a.avif', bytes('\0\0\0\x18ftypavif'))).toBe('image')
    expect(photoFamily('', 'no-type', jpeg)).toBe('unknown')
    expect(photoFamily('application/pdf', 'a.pdf', bytes('%PDF-1.7'))).toBe('other')
  })
})

describe('fitPhoto', () => {
  it('leaves photos within the limit alone', () => {
    const size = { w: 8192, h: 6000 }
    expect(fitPhoto(size, 8192, 1e8)).toBe(size)
  })

  it('scales larger ones to the longest side, keeping their shape', () => {
    expect(fitPhoto({ w: 12000, h: 6000 }, 8192, 1e8)).toEqual({ w: 8192, h: 4096 })
    expect(fitPhoto({ w: 100, h: 16384 }, 8192, 1e8)).toEqual({ w: 50, h: 8192 })
  })

  it('respects devices with small canvases', () => {
    const { w, h } = fitPhoto({ w: 12000, h: 9000 }, 8192, 16_777_216)
    expect(w * h).toBeLessThanOrEqual(16_777_216)
    expect(w / h).toBeCloseTo(4 / 3, 2)
  })
})

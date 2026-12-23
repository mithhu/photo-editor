interface CropRegion {
  sx: number
  sy: number
  sw: number
  sh: number
}

/**
 * Compute center-crop region (sx, sy, sw, sh) for given dimensions and aspect ratio.
 */
export function getCropRegion(w: number, h: number, ratio: string): CropRegion {
  if (ratio === 'original') return { sx: 0, sy: 0, sw: w, sh: h }

  const ratios: Record<string, number> = {
    '1:1': 1,
    '4:5': 4 / 5,
    '16:9': 16 / 9,
    '9:16': 9 / 16,
    '3:4': 3 / 4,
    '2:3': 2 / 3,
  }
  const targetRatio: number | undefined = ratios[ratio]
  if (!targetRatio) return { sx: 0, sy: 0, sw: w, sh: h }

  const currentRatio: number = w / h
  let sx: number = 0, sy: number = 0, sw: number = w, sh: number = h

  if (currentRatio > targetRatio) {
    sw = h * targetRatio
    sx = (w - sw) / 2
  } else {
    sh = w / targetRatio
    sy = (h - sh) / 2
  }

  return { sx, sy, sw, sh }
}

export const CROP_RATIOS: string[] = ['original', '1:1', '4:5', '16:9', '9:16', '3:4', '2:3', 'custom']


export interface CropBox { x: number; y: number; w: number; h: number }

const MIN_CROP = 0.01

/** Change one number of a crop (fractions of the photo), keeping it inside the photo. */
export function setCropSide(crop: CropBox, side: keyof CropBox, value: number): CropBox {
  if (side === 'x' || side === 'y') {
    const length = side === 'x' ? 'w' : 'h'
    const start = Math.max(0, Math.min(1 - MIN_CROP, value))
    return { ...crop, [side]: start, [length]: Math.min(crop[length], 1 - start) }
  }
  const start = side === 'w' ? 'x' : 'y'
  const length = Math.max(MIN_CROP, Math.min(1, value))
  return { ...crop, [side]: length, [start]: Math.min(crop[start], 1 - length) }
}

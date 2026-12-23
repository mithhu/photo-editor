export interface PhotoFit {
  scale: number
  /** Pixels to move the photo up */
  lift: number
}

/** Smallest the photo gets, so it stays recognisable on a phone held sideways */
const MIN_SCALE = 0.3

/**
 * How to show a photo that is centred in a space whose lower part is covered:
 * centre it in what is left, and shrink it only if it doesn't fit there.
 */
export function fitAboveCover(space: number, covered: number, photo: number): PhotoFit {
  if (covered <= 0 || space <= 0 || photo <= 0) return { scale: 1, lift: 0 }
  const free = Math.max(0, space - covered)
  return { scale: Math.max(MIN_SCALE, Math.min(1, free / photo)), lift: covered / 2 }
}

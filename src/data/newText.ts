import type { TextOverlay } from '../types'

export function newText(id: string, text: Partial<TextOverlay>): TextOverlay {
  return {
    text: 'Your text here',
    x: 0.5,
    y: 0.5,
    fontSize: 32,
    color: '#ffffff',
    fontFamily: 'sans-serif',
    fontWeight: 'normal',
    fontStyle: 'normal',
    textShadow: true,
    opacity: 1,
    rotation: 0,
    ...text,
    id,
  }
}

/** Middle of the photo, or below or above the texts that are already there */
export function spotForNewText(existing: TextOverlay[]): { x: number; y: number } {
  for (const x of [0.5, 0.35, 0.65]) {
    for (const y of [0.5, 0.62, 0.74, 0.86, 0.38, 0.26, 0.14]) {
      if (!existing.some((t) => Math.abs(t.x - x) < 0.1 && Math.abs(t.y - y) < 0.1)) return { x, y }
    }
  }
  return { x: 0.5, y: 0.5 }
}

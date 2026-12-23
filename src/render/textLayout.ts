import type { TextOverlay } from '../types'
import { fontStack } from './fonts'
import type { Point } from './layout'

const LINE_HEIGHT = 1.25

type Measure = (text: string) => number

/** Split text at its own line breaks, and between words where a line would be wider than `maxWidth`. */
export function wrapText(text: string, maxWidth: number, measure: Measure): string[] {
  return text.split('\n').flatMap((line) => {
    if (measure(line) <= maxWidth) return [line]
    const lines: string[] = []
    let current = ''
    for (const word of line.split(' ')) {
      const longer = current ? `${current} ${word}` : word
      if (current && measure(longer) > maxWidth) {
        lines.push(current)
        current = word
      } else {
        current = longer
      }
    }
    return [...lines, current]
  })
}

/** Longest line that fits the photo at the text's angle */
export function roomForText(rotation: number, photoW: number, photoH: number): number {
  const angle = (rotation * Math.PI) / 180
  const room = Math.min(photoW / Math.max(1e-6, Math.abs(Math.cos(angle))), photoH / Math.max(1e-6, Math.abs(Math.sin(angle))))
  return room * 0.96
}

export interface TextBlock {
  lines: string[]
  width: number
  height: number
  lineHeight: number
}

/** Font and lines of a text, in layout pixels. Leaves the font set on `ctx`. */
export function layoutText(ctx: CanvasRenderingContext2D, t: TextOverlay, photoW: number, photoH: number): TextBlock {
  const weight = t.fontWeight === 'bold' ? 'bold' : 'normal'
  const style = t.fontStyle === 'italic' ? 'italic' : 'normal'
  const fontSize = t.fontSize ?? 32
  ctx.font = `${style} ${weight} ${fontSize}px ${fontStack(t.fontFamily)}`
  const measure: Measure = (text) => ctx.measureText(text).width
  const lines = wrapText(t.text || 'Text', roomForText(t.rotation ?? 0, photoW, photoH), measure)
  const lineHeight = fontSize * LINE_HEIGHT
  return { lines, width: Math.max(...lines.map(measure)), height: lines.length * lineHeight, lineHeight }
}

/** Is `offset` (from the text's centre) on the text, allowing for its angle? */
export function isOnText(block: Pick<TextBlock, 'width' | 'height'>, rotation: number, offset: Point): boolean {
  const angle = (-rotation * Math.PI) / 180
  const x = offset.x * Math.cos(angle) - offset.y * Math.sin(angle)
  const y = offset.x * Math.sin(angle) + offset.y * Math.cos(angle)
  // Small text still needs room for a finger
  return Math.abs(x) < Math.max(60, block.width + 16) / 2 && Math.abs(y) < Math.max(40, block.height) / 2
}

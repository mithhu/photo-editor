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

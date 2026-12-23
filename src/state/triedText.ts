import type { TextOverlay } from '../types'

/**
 * Texts exactly as a quote or template added them. Edits replace the object, so
 * a text that is still in here was only tried out, and the next one takes its
 * place. Undo brings back the same objects, so this keeps working after it.
 */
const untouched = new WeakSet<TextOverlay>()

export function addTried(existing: TextOverlay[], added: TextOverlay[]): TextOverlay[] {
  added.forEach((text) => untouched.add(text))
  return [...existing, ...added]
}

export function withoutTried(texts: TextOverlay[]): TextOverlay[] {
  return texts.filter((text) => !untouched.has(text))
}

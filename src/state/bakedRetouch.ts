/**
 * Tools that replace the photo work on the retouched photo, so the retouching becomes
 * part of the new one ("baked in") and must not be replayed on top of it again.
 */
import type { RetouchOp } from '../types'

/** What was retouched since `baked`, or null when some of `baked` has been undone. */
export function retouchSince(current: readonly RetouchOp[], baked: readonly RetouchOp[]): RetouchOp[] | null {
  if (!baked.every((op) => current.includes(op))) return null
  return current.filter((op) => !baked.includes(op))
}

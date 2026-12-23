/**
 * Fits the text of a template to the open photo. Templates are designed for one
 * photo size; on another, fixed sizes would run into each other or off the edge.
 */
import type { TextOverlay } from '../types'
import type { Size } from '../render/layout'

/** Size of a text as it will be drawn, in layout pixels, before turning it */
export type MeasureText = (text: TextOverlay, photo: Size) => { width: number; height: number; lines: number }

/** Photo size, in layout pixels, at which font sizes are used as they are */
const DESIGN = { w: 700, h: 560 }
const MIN_FONT = 12
/** Smallest text that still reads well, compared to the size of the photo */
const MIN_FONT_SHARE = 0.032
/** Part of the photo kept free along its edges */
const EDGE = 0.03

const minFont = (photo: Size): number => Math.max(MIN_FONT, Math.round(Math.sqrt(photo.w * photo.h) * MIN_FONT_SHARE))

interface Box { x: number; y: number; w: number; h: number }

const clamp = (v: number, min: number, max: number): number => (min > max ? (min + max) / 2 : Math.min(max, Math.max(min, v)))

function boxOf(text: TextOverlay, photo: Size, measure: MeasureText): Box {
  const { width, height } = measure(text, photo)
  const angle = ((text.rotation ?? 0) * Math.PI) / 180
  const cos = Math.abs(Math.cos(angle)), sin = Math.abs(Math.sin(angle))
  return { x: text.x * photo.w, y: text.y * photo.h, w: width * cos + height * sin, h: width * sin + height * cos }
}

const overlap = (a: Box, b: Box, gap: number): boolean =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + gap

function fitFont(text: TextOverlay, photo: Size, measure: MeasureText): TextOverlay {
  const scale = clamp(Math.min(photo.w / DESIGN.w, photo.h / DESIGN.h), 0.4, 1.6)
  const fitted = { ...text, fontSize: Math.max(minFont(photo), Math.round(text.fontSize * scale)) }
  const intended = text.text.split('\n').length
  // Rather smaller than broken into more lines than designed, unless it would become hard to read
  const smallest = Math.max(MIN_FONT, Math.round(fitted.fontSize * 0.6))
  let trial = fitted
  while (measure(trial, photo).lines > intended && trial.fontSize > smallest) trial = { ...trial, fontSize: trial.fontSize - 1 }
  return measure(trial, photo).lines > intended ? fitted : trial
}

/** New texts, sized and moved to stay inside the photo and off each other and, where there is room, off `existing`. */
export function placeText(texts: TextOverlay[], existing: TextOverlay[], photo: Size, measure: MeasureText): TextOverlay[] {
  if (texts.length === 0 || photo.w <= 0 || photo.h <= 0) return texts
  const edge = Math.min(photo.w, photo.h) * EDGE
  const gap = photo.h * 0.01
  let placed = texts.map((t) => fitFont(t, photo, measure))
  let boxes = placed.map((t) => boxOf(t, photo, measure))

  // Too much text for the height: all of it a bit smaller
  const tallest = (): number => boxes.reduce((sum, b) => sum + b.h + gap, 0)
  for (let i = 0; i < 12 && tallest() > photo.h - 2 * edge; i++) {
    placed = placed.map((t) => ({ ...t, fontSize: Math.max(MIN_FONT, Math.floor(t.fontSize * 0.9)) }))
    boxes = placed.map((t) => boxOf(t, photo, measure))
  }

  const inside = (b: Box): void => {
    b.x = clamp(b.x, edge + b.w / 2, photo.w - edge - b.w / 2)
    b.y = clamp(b.y, edge + b.h / 2, photo.h - edge - b.h / 2)
  }
  boxes.forEach(inside)
  const order = boxes.map((_, i) => i).sort((a, b) => boxes[a].y - boxes[b].y)
  // From the top, move each below the ones it would cover; then from the bottom, back inside the photo
  order.forEach((i, k) => {
    for (const j of order.slice(0, k)) if (overlap(boxes[i], boxes[j], gap)) boxes[i].y = boxes[j].y + (boxes[i].h + boxes[j].h) / 2 + gap
  })
  for (let k = order.length - 1; k >= 0; k--) {
    const box = boxes[order[k]]
    box.y = Math.min(box.y, photo.h - edge - box.h / 2)
    for (const j of order.slice(k + 1)) if (overlap(box, boxes[j], gap)) box.y = boxes[j].y - (box.h + boxes[j].h) / 2 - gap
  }

  const others = existing.map((t) => boxOf(t, photo, measure))
  const top = Math.min(...boxes.map((b) => b.y - b.h / 2)) - edge, bottom = photo.h - edge - Math.max(...boxes.map((b) => b.y + b.h / 2))
  const isFree = (shift: number): boolean => !boxes.some((b) => others.some((o) => overlap({ ...b, y: b.y + shift }, o, gap)))
  let shift = 0
  if (!isFree(0)) {
    const step = photo.h / 100
    for (let d = step; d <= photo.h; d += step) {
      const free = [d, -d].find((s) => s <= bottom && -s <= top && isFree(s))
      if (free !== undefined) { shift = free; break }
    }
  }
  return placed.map((t, i) => ({ ...t, x: boxes[i].x / photo.w, y: (boxes[i].y + shift) / photo.h }))
}

type Colour = readonly [number, number, number]

const luminance = (rgb: Colour): number => {
  const [r, g, b] = rgb.map((v) => (v <= 10 ? v / 3295 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

const contrast = (a: number, b: number): number => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)

/** Below this, text of any size is a strain to read */
const MIN_CONTRAST = 2.2
const LIGHT = '#ffffff', DARK = '#1a1a1a'

/** The text as designed, or in white or near-black if its colour gets lost on what is behind it. */
export function keepReadable(text: TextOverlay, behind: Colour): TextOverlay {
  const hex = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(text.color)
  if (!hex) return text
  const back = luminance(behind)
  const own: Colour = [parseInt(hex[1], 16), parseInt(hex[2], 16), parseInt(hex[3], 16)]
  if (contrast(luminance(own), back) >= MIN_CONTRAST) return text
  // White is the usual look, so dark only where white would not do either. Its shadow would only smudge it.
  return contrast(1, back) >= MIN_CONTRAST ? { ...text, color: LIGHT, textShadow: true } : { ...text, color: DARK, textShadow: false }
}

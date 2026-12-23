/** Fills a painted or selected part of the photo from its surroundings, in a worker. */
import type { RemoveOp, SelectionEdit } from '../types'
import type { InpaintReply, InpaintRequest } from '../workers/inpaintWorker'
import type { Point } from './layout'
import { getRenderLimits } from './limits'
import { maskBounds, planArea, strokeBounds, TOO_LITTLE_LEFT } from './removalArea'
import { countChanged, toRemoveOp } from './removalPatch'
import { maskToCanvas, workingSize, type PhotoSource } from './retouch'

/** What to remove, in fractions of the photo. The radius is a fraction of its width. */
export type RemovalTarget = { points: Point[]; radius: number } | { selection: SelectionEdit }

/** A message meant for the user */
export class RemovalError extends Error {}

export interface RemovalJob {
  result: Promise<RemoveOp>
  /** Stops the work at once; `result` then never settles */
  cancel: () => void
}

function openCanvas(w: number, h: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas.getContext('2d', { willReadFrequently: true })!
}

/** Trace painted points; a single tap becomes a dot. */
export function tracePainted(ctx: CanvasRenderingContext2D, points: Point[], radius: number, scale: { w: number; h: number }): void {
  ctx.lineWidth = radius * 2 * scale.w
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  points.forEach((p) => ctx.lineTo(p.x * scale.w, p.y * scale.h))
  if (points.length === 1) ctx.lineTo(points[0].x * scale.w, points[0].y * scale.h + 0.01)
  ctx.stroke()
}

function prepare(photo: PhotoSource, target: RemovalTarget): { request: InpaintRequest; offset: Point } {
  const size = workingSize(photo)
  const hole = 'points' in target
    ? strokeBounds(target.points.map((p) => ({ x: p.x * size.w, y: p.y * size.h })), target.radius * size.w, size)
    : maskBounds(new Uint8Array(target.selection.mask), { w: target.selection.width, h: target.selection.height }, size)
  if (!hole) throw new RemovalError('There is nothing to remove there. Paint over a part of the photo.')
  const plan = planArea(hole, size, getRenderLimits().maxPixels)
  if ('problem' in plan) throw new RemovalError(plan.problem)
  const { area } = plan

  const picture = openCanvas(area.w, area.h)
  picture.drawImage(photo, -area.x, -area.y, size.w, size.h)
  const data = picture.getImageData(0, 0, area.w, area.h).data

  const painted = openCanvas(area.w, area.h)
  painted.translate(-area.x, -area.y)
  let grow = 2
  if ('points' in target) {
    tracePainted(painted, target.points, target.radius, size)
    // Painting is rarely exact, least of all with a wide brush.
    grow += Math.round(target.radius * size.w * 0.2)
  } else {
    const { mask, width, height } = target.selection
    painted.drawImage(maskToCanvas(new Uint8Array(mask), width, height), 0, 0, size.w, size.h)
    // A wand selection stops short of the blurry edge of what was selected.
    grow += Math.ceil(size.w / width)
  }
  const alpha = painted.getImageData(0, 0, area.w, area.h).data
  const mask = new Uint8Array(area.w * area.h)
  for (let i = 0; i < mask.length; i++) mask[i] = alpha[i * 4 + 3] >= 64 ? 1 : 0
  return { request: { data: data.buffer, mask: mask.buffer, width: area.w, height: area.h, grow }, offset: area }
}

/** Share of the photo that looks clearly different after `op`, which was made from `photo` */
export function visibleShare(photo: PhotoSource, op: RemoveOp): number {
  const size = workingSize(photo)
  const area = openCanvas(op.width, op.height)
  area.drawImage(photo, -Math.round(op.x * size.w), -Math.round(op.y * size.h), size.w, size.h)
  return countChanged(op, area.getImageData(0, 0, op.width, op.height).data) / (size.w * size.h)
}

/** Throws RemovalError at once when the area can't be filled. */
export function startRemoval(photo: PhotoSource, target: RemovalTarget, onProgress: (fraction: number) => void): RemovalJob {
  const size = workingSize(photo)
  const { request, offset } = prepare(photo, target)
  // A worker per job: stopping it is the only way to cancel, and it gives the memory back.
  const worker = new Worker(new URL('../workers/inpaintWorker.ts', import.meta.url), { type: 'module' })
  const result = new Promise<RemoveOp>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<InpaintReply>) => {
      if (data.type === 'progress') {
        onProgress(data.fraction)
        return
      }
      worker.terminate()
      if (data.type === 'done') resolve(toRemoveOp(data.patch, offset, size))
      else reject(new RemovalError(TOO_LITTLE_LEFT))
    }
    worker.onerror = () => {
      worker.terminate()
      reject(new Error('The removal worker failed'))
    }
  })
  worker.postMessage(request, [request.data, request.mask])
  return { result, cancel: () => worker.terminate() }
}

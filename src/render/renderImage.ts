/**
 * The one renderer behind the preview, export, sharing and batch editing.
 * Anything that changes how a photo looks belongs here (or in stages.ts), so
 * what people see on screen is what they get in the file.
 */
import { FILTER_PRESETS } from '../constants'
import type { EditState, FaceKeypoint } from '../types'
import { isWebGLAvailable, type WebGLRenderParams } from '../utils/webglRenderer'
import { drawFaceLayers, type FaceLayer } from './faceLayer'
import { gradeInTiles, tileSizesFor } from './gradeTiles'
import { computeLayout, computeOutputSize, sourceToLayout, type Layout, type Matrix, type OutputSize, type Size } from './layout'
import { getRenderLimits } from './limits'
import { processPixels } from './pixelWorkerClient'
import { RenderError } from './renderError'
import { getRetouchedSource, sourceSize, type PhotoSource } from './retouch'
import { drawPatches, type PhotoPatch } from './touchedParts'
import { drawOverlays, drawPostEffects, type StageContext } from './stages'
import { toneFromSliders } from './toneMath'

export interface RenderInput {
  /** The original photo. Retouching is applied by the renderer. */
  source: PhotoSource
  edits: EditState
  /** Space the preview had available; fixes the size of text, brushes and frames */
  viewport: Size
  /** Output of the face pipeline for the retouched source, if any */
  beauty?: FaceLayer[] | null
  /** Landmarks in source pixels */
  faceKeypoints?: FaceKeypoint[] | null
  options?: RenderOptions
}

export interface RenderOptions {
  /** Below 1 for a smaller picture, when the full size turned out to be too much */
  scale?: number
}

export interface RenderResult {
  canvas: HTMLCanvasElement
  /** True when the device forced a smaller size than the photo's own */
  limited: boolean
}

/** Edits that affect the cached, colour-graded base image. Others are drawn over it. */
export const BASE_EDIT_KEYS = [
  'rotation', 'flipH', 'flipV', 'cropRatio', 'customCrop', 'perspective',
  'brightness', 'contrast', 'saturation', 'exposure', 'highlights', 'shadows', 'warmth', 'tint',
  'vibrance', 'clarity', 'dehaze', 'vignette', 'preset', 'filterStrength', 'hsl', 'curves', 'colorGrade', 'splitTone',
  'filmEmulation', 'filmIntensity', 'filmGrain', 'tiltShift', 'grain', 'selectiveColor', 'lut', 'gradientMap',
  'chromaticAberration', 'sharpen', 'glitch', 'oilPaint', 'posterize', 'solarize', 'emboss', 'channelMixer',
] as const satisfies readonly (keyof EditState)[]

const anyNonZero = (o: object | null | undefined): boolean => !!o && Object.values(o).some((v) => v !== 0)

function hasColorWork(e: EditState, hasFilter: boolean): boolean {
  const m = e.channelMixer
  const mixerChanged = !!m && ([['red', 'r'], ['green', 'g'], ['blue', 'b']] as const).some(([row, own]) =>
    (['r', 'g', 'b'] as const).some((c) => m[row][c] !== (c === own ? 100 : 0)))
  const curvesChanged = !!e.curves && Object.values(e.curves).some((pts) =>
    pts.length > 2 || (pts.length === 2 && (pts[0][0] !== 0 || pts[0][1] !== 0 || pts[1][0] !== 1 || pts[1][1] !== 1)))
  return hasFilter
    || e.brightness !== 1 || e.contrast !== 1 || e.saturation !== 1
    || e.exposure !== 1 || e.highlights !== 1 || e.shadows !== 1
    || e.warmth !== 0 || e.tint !== 0 || e.vibrance !== 0 || e.clarity !== 0 || e.dehaze !== 0
    || e.vignette > 0 || e.filmGrain > 0 || !!e.filmEmulation
    || e.chromaticAberration > 0 || e.sharpen > 0 || e.emboss > 0 || e.posterize >= 2 || e.solarize > 0
    || !!e.selectiveColor?.enabled || !!e.gradientMap?.enabled
    || (e.grain?.amount ?? 0) > 0 || (e.tiltShift?.blur ?? 0) > 0
    || (e.splitTone?.highlightSat ?? 0) > 0 || (e.splitTone?.shadowSat ?? 0) > 0
    || (!!e.hsl && Object.values(e.hsl).some(anyNonZero))
    || (!!e.colorGrade && Object.values(e.colorGrade).some(anyNonZero))
    || mixerChanged || curvesChanged
}

export function needsPixelWorker(e: EditState): boolean {
  return e.oilPaint > 0 || e.glitch > 0 || !!e.lut
}

/** Preview device pixels are the reference for grain, blur and sharpening sizes. */
export function effectScaleFor(pixelRatio: number): number {
  return pixelRatio / (window.devicePixelRatio || 1)
}

export interface Geometry { layout: Layout; toLayout: Matrix; source: Size }

export function computeGeometry(source: Size, edits: EditState, viewport: Size): Geometry {
  const layout = computeLayout(source, edits, viewport)
  return { layout, toLayout: sourceToLayout(layout, edits), source }
}

/** Photo + face effects + colour grading. Throws if the GPU step was needed but failed. */
export function renderBase(
  canvas: HTMLCanvasElement,
  photo: PhotoSource,
  beauty: FaceLayer[] | null | undefined,
  { layout, toLayout, source }: Geometry,
  edits: EditState,
  pixelRatio: number,
  /** Retouched parts to show in place of the photo's own */
  patches: PhotoPatch[] = [],
): void {
  const drawPhoto = (): void => {
    canvas.width = Math.max(1, Math.round(layout.width * pixelRatio))
    canvas.height = Math.max(1, Math.round(layout.height * pixelRatio))
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingQuality = 'high'
    ctx.save()
    ctx.setTransform(canvas.width / layout.width, 0, 0, canvas.height / layout.height, 0, 0)
    ctx.transform(...toLayout)
    const { crop } = layout
    ctx.beginPath()
    ctx.rect(crop.x, crop.y, crop.w, crop.h)
    const covers = crop.x <= 0 && crop.y <= 0 && crop.w >= source.w && crop.h >= source.h
    if (!covers) ctx.clip()
    ctx.drawImage(photo, 0, 0, source.w, source.h)
    drawPatches(ctx, patches, source)
    if (beauty) drawFaceLayers(ctx, beauty, source)
    ctx.restore()
  }
  drawPhoto()

  const filter = edits.filterStrength > 0 ? FILTER_PRESETS.find((p) => p.id === edits.preset) : undefined
  if (!hasColorWork(edits, !!filter && (filter.ops.length > 0 || !!filter.look))) return

  const params: WebGLRenderParams = {
    tone: toneFromSliders(edits),
    brightness: edits.brightness,
    contrast: edits.contrast,
    saturation: edits.saturation,
    warmth: edits.warmth,
    tint: edits.tint,
    vibrance: edits.vibrance,
    clarity: edits.clarity,
    dehaze: edits.dehaze,
    filterOps: filter?.ops,
    look: filter?.look,
    filterStrength: edits.filterStrength,
    hsl: edits.hsl,
    curves: edits.curves,
    colorGrade: edits.colorGrade,
    splitTone: edits.splitTone,
    selectiveColor: edits.selectiveColor,
    filmEmulation: edits.filmEmulation,
    filmIntensity: edits.filmIntensity ?? 1,
    posterize: edits.posterize >= 2 ? edits.posterize : 0,
    solarize: edits.solarize,
    channelMixer: edits.channelMixer,
    gradientMap: edits.gradientMap,
    chromaticAberration: edits.chromaticAberration,
    sharpen: edits.sharpen,
    emboss: edits.emboss,
    vignette: edits.vignette,
    grain: edits.grain,
    filmGrain: edits.filmGrain,
    tiltShift: edits.tiltShift,
    effectScale: effectScaleFor(pixelRatio),
  }
  // Graphics memory is often smaller than a large photo, so try smaller and smaller tiles
  for (const [attempt, tileSize] of tileSizesFor(canvas).entries()) {
    if (attempt > 0) drawPhoto()
    if (gradeInTiles(canvas, params, tileSize)) return
    if (!isWebGLAvailable()) break
  }
  if (!isWebGLAvailable()) {
    throw new RenderError('Colour edits need graphics acceleration, which is switched off or not working in this browser', false)
  }
  throw new RenderError('It is too large for this device to apply your colour edits at full size', true)
}

/** Oil paint, glitch and LUT. Resolves with new pixels for the base canvas. */
export function runPixelWorker(canvas: HTMLCanvasElement, edits: EditState, pixelRatio: number): Promise<ImageData> {
  const image = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
  return processPixels(image, {
    glitch: edits.glitch,
    oilPaint: edits.oilPaint,
    lut: edits.lut,
    effectScale: effectScaleFor(pixelRatio),
  })
}

export function makeStage(canvas: HTMLCanvasElement, geometry: Geometry, edits: EditState, faceKeypoints?: FaceKeypoint[] | null): StageContext {
  const ctx = canvas.getContext('2d')!
  const pixelRatio = canvas.width / geometry.layout.width
  ctx.setTransform(pixelRatio, 0, 0, canvas.height / geometry.layout.height, 0, 0)
  return { ctx, ...geometry, pixelRatio, edits, faceKeypoints }
}

/** Dimensions a full-quality render will have, without rendering anything. */
export function getOutputSize(source: Size, edits: EditState, viewport: Size): OutputSize {
  return computeOutputSize(computeLayout(source, edits, viewport), edits.resize, getRenderLimits())
}

/** Render the edited photo at its own resolution (or the Resize tool's dimensions). */
export async function renderImage({ source, edits, viewport, beauty, faceKeypoints, options }: RenderInput): Promise<RenderResult> {
  const size = sourceSize(source)
  const geometry = computeGeometry(size, edits, viewport)
  const limits = getRenderLimits()
  const full = computeOutputSize(geometry.layout, edits.resize, limits)
  const output = options?.scale
    ? computeOutputSize(geometry.layout, edits.resize, { ...limits, maxDimension: Math.max(full.width, full.height) * options.scale })
    : full
  const canvas = document.createElement('canvas')

  renderBase(canvas, getRetouchedSource(source, edits.retouch), beauty, geometry, edits, output.pixelRatio)
  if (needsPixelWorker(edits)) {
    canvas.getContext('2d')!.putImageData(await runPixelWorker(canvas, edits, output.pixelRatio), 0, 0)
  }
  const stage = makeStage(canvas, geometry, edits, faceKeypoints)
  drawPostEffects(stage)
  drawOverlays(stage)

  if (canvas.width === output.width && canvas.height === output.height) return { canvas, limited: output.limited }
  const resized = document.createElement('canvas')
  resized.width = output.width
  resized.height = output.height
  const rctx = resized.getContext('2d')!
  rctx.imageSmoothingQuality = 'high'
  rctx.drawImage(canvas, 0, 0, output.width, output.height)
  return { canvas: resized, limited: output.limited }
}

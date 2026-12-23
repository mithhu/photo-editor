/**
 * Face landmarks from MediaPipe Face Mesh: 468 points plus 10 for the irises.
 *
 * The model ships with the app (see vite.config.js), so it needs no other
 * website. It is downloaded the first time a photo is opened.
 */
import type { FaceMesh, FaceMeshConfig, NormalizedLandmarkList, Results } from '@mediapipe/face_mesh'
import type { DetectedFace } from '../types'

export type FaceToolsStatus = 'idle' | 'loading' | 'ready' | 'failed'

declare global {
  interface Window {
    /** face_mesh.js is a plain script that adds its class to the page */
    FaceMesh?: new (config: FaceMeshConfig) => FaceMesh
  }
}

const MIME_TYPES: Record<string, string> = { js: 'text/javascript', wasm: 'application/wasm' }

/** Smallest module using SIMD, which older browsers reject */
const SIMD_TEST = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 10, 9, 1, 7, 0, 65, 0, 253, 15, 26, 11])

let loading: Promise<FaceMesh> | null = null
/** MediaPipe can only look at one photo at a time */
let queue: Promise<unknown> = Promise.resolve()

let status: FaceToolsStatus = 'idle'
const listeners = new Set<() => void>()

function setStatus(next: FaceToolsStatus): void {
  if (next === status) return
  status = next
  listeners.forEach((listener) => listener())
}

export function getFaceToolsStatus(): FaceToolsStatus {
  return status
}

export function subscribeToFaceTools(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

async function fetchFile(name: string): Promise<string> {
  const response = await fetch(`${import.meta.env.BASE_URL}${import.meta.env.VITE_FACE_MESH_DIR}/${name}`)
  // Some hosts answer a missing file with the app's own page.
  if (!response.ok || response.headers.get('content-type')?.includes('text/html')) {
    throw new Error(`${name} is missing (${response.status})`)
  }
  const type = MIME_TYPES[name.split('.').pop() ?? ''] ?? 'application/octet-stream'
  return URL.createObjectURL(new Blob([await response.arrayBuffer()], { type }))
}

function runScript(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = url
    script.onload = () => { script.remove(); resolve() }
    script.onerror = () => { script.remove(); reject(new Error('The face model could not start')) }
    document.head.appendChild(script)
  })
}

/** Without WebGL, MediaPipe shows a browser alert and then hangs. */
function assertWebGL(): void {
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl')
  if (!gl) throw new Error('Face tools need graphics acceleration')
  gl.getExtension('WEBGL_lose_context')?.loseContext()
}

async function startFaceMesh(): Promise<FaceMesh> {
  assertWebGL()
  const wasm = WebAssembly.validate(SIMD_TEST) ? 'face_mesh_solution_simd_wasm_bin' : 'face_mesh_solution_wasm_bin'
  const names = [
    'face_mesh.js', 'face_mesh.binarypb', 'face_mesh_solution_packed_assets_loader.js',
    'face_mesh_solution_packed_assets.data', `${wasm}.js`, `${wasm}.wasm`,
  ]
  // MediaPipe never reports a failed download, so fetch everything first and hand over local copies.
  const downloads = await Promise.allSettled(names.map(fetchFile))
  const urls = new Map<string, string>()
  downloads.forEach((d, i) => { if (d.status === 'fulfilled') urls.set(names[i], d.value) })
  try {
    const failed = downloads.find((d) => d.status === 'rejected')
    if (failed) throw failed.reason
    if (!window.FaceMesh) await runScript(urls.get('face_mesh.js')!)
    if (!window.FaceMesh) throw new Error('The face model could not start')
    const mesh = new window.FaceMesh({ locateFile: (name) => urls.get(name) ?? name })
    mesh.setOptions({ maxNumFaces: 4, refineLandmarks: true, selfieMode: false })
    await mesh.initialize()
    return mesh
  } finally {
    urls.forEach((url) => URL.revokeObjectURL(url))
  }
}

/** Get the model ready. After a failure, the next call tries again. */
export function loadFaceMesh(): Promise<FaceMesh> {
  if (!loading) {
    setStatus('loading')
    loading = startFaceMesh()
    loading.then(() => setStatus('ready'), (err) => {
      console.warn('[FaceMesh] Could not load:', err)
      loading = null
      setStatus('failed')
    })
  }
  return loading
}

function toPixels(landmarks: NormalizedLandmarkList, width: number, height: number): DetectedFace {
  return { keypoints: landmarks.map(({ x, y, z }) => ({ x: x * width, y: y * height, z: z * width })) }
}

function emptyPicture(): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 32
  canvas.getContext('2d')!.fillRect(0, 0, 32, 32)
  return canvas
}

/** True after a photo with a face: the model expects the next one in the same place */
let followsFace = false

async function detect(input: HTMLCanvasElement): Promise<DetectedFace[]> {
  const mesh = await loadFaceMesh()
  let found: NormalizedLandmarkList[] = []
  try {
    // It follows faces like in a video, and would start from the last photo's
    // position. An empty picture makes it forget; reset() is several times slower.
    if (followsFace) {
      mesh.onResults(() => undefined)
      await mesh.send({ image: emptyPicture() })
    }
    mesh.onResults((results: Results) => { found = results.multiFaceLandmarks ?? [] })
    await mesh.send({ image: input })
    followsFace = found.length > 0
  } catch (err) {
    // A crashed model stays broken, so start a new one next time.
    loading = null
    followsFace = false
    setStatus('failed')
    mesh.close().catch(() => undefined)
    throw err
  }
  return found.map((landmarks) => toPixels(landmarks, input.width, input.height))
}

/** Landmarks in `input` pixels, or an empty list without faces. Rejects if the model cannot run. */
export function detectFaceLandmarks(input: HTMLCanvasElement): Promise<DetectedFace[]> {
  const result = queue.then(() => detect(input))
  queue = result.catch(() => undefined)
  return result
}

/**
 * Key landmark indices for MediaPipe Face Mesh (468 points).
 * These map to anatomical regions used for beauty filters.
 */
export const FACE_REGIONS: Record<string, number[]> = {
  leftEye: [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246],
  rightEye: [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398],
  leftEyebrow: [70, 63, 105, 66, 107, 55, 65, 52, 53, 46],
  rightEyebrow: [300, 293, 334, 296, 336, 285, 295, 282, 283, 276],
  lips: [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185],
  upperLip: [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146],
  lowerLip: [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291],
  innerLips: [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95],
  nose: [1, 2, 98, 327, 168, 6, 197, 195, 5, 4, 19, 94, 2],
  noseTip: [1, 2, 4, 5, 195],
  leftCheek: [116, 123, 147, 187, 205, 36, 142, 126],
  rightCheek: [345, 352, 376, 411, 425, 266, 371, 355],
  jawline: [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109],
  forehead: [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109],
  faceOval: [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109],
  leftIris: [468, 469, 470, 471, 472],
  rightIris: [473, 474, 475, 476, 477],
}

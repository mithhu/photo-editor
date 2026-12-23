import { readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { ENGINE_FILES, resourceList, WEIGHTS_FOLDER, WEIGHTS_VERSION } from './scripts/background-removal-files.js'
import { offlineFiles } from './scripts/offline-files.js'
import { backgroundRemovalWithoutEval, faceEngineWithoutEval } from './scripts/without-eval.js'

const faceMeshSource = path.dirname(createRequire(import.meta.url).resolve('@mediapipe/face_mesh/package.json'))
const faceMeshVersion = JSON.parse(readFileSync(path.join(faceMeshSource, 'package.json'), 'utf8')).version
/** The version is in the path so that public/sw.js can keep these files for good. The last number is for our own changes (scripts/without-eval.js). */
const FACE_MESH_DIR = `mediapipe/face_mesh-${faceMeshVersion}-1`
/** Two builds of the engine: older Safari versions cannot run the SIMD one. */
const FACE_MESH_FILES = [
  'face_mesh.js',
  'face_mesh.binarypb',
  'face_mesh_solution_packed_assets_loader.js',
  'face_mesh_solution_packed_assets.data',
  'face_mesh_solution_simd_wasm_bin.js',
  'face_mesh_solution_simd_wasm_bin.wasm',
  'face_mesh_solution_wasm_bin.js',
  'face_mesh_solution_wasm_bin.wasm',
]

/** The library's own copy of the engine, so the two always match */
const engineSource = path.dirname(createRequire(createRequire(import.meta.url).resolve('@imgly/background-removal')).resolve('onnxruntime-web'))
const engineVersion = JSON.parse(readFileSync(path.join(engineSource, '../package.json'), 'utf8')).version
const BACKGROUND_REMOVAL_DIR = `background-removal/engine-${engineVersion}-weights-${WEIGHTS_VERSION}`

/** Files we serve from our own site instead of loading them from someone else's */
const HOSTED_FILES = new Map([
  ...FACE_MESH_FILES.map((name) => [`${FACE_MESH_DIR}/${name}`, () => {
    const file = readFileSync(path.join(faceMeshSource, name))
    return name.endsWith('_bin.js') ? faceEngineWithoutEval(file.toString()) : file
  }]),
  ...ENGINE_FILES.map((name) => [`${BACKGROUND_REMOVAL_DIR}/${name}`, () => readFileSync(path.join(engineSource, name))]),
  [`${BACKGROUND_REMOVAL_DIR}/resources.json`, () => JSON.stringify(resourceList((name) => statSync(path.join(engineSource, name)).size))],
])
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json' }

/** Serves the hosted files, in development and in builds. */
function hostedFiles() {
  return {
    name: 'hosted-files',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = (req.url ?? '').split('?')[0].slice(1)
        const read = HOSTED_FILES.get(name)
        if (!read) return next()
        res.setHeader('Content-Type', TYPES[path.extname(name)] ?? 'application/octet-stream')
        res.setHeader('Cache-Control', 'max-age=3600')
        res.end(read())
      })
    },
    generateBundle() {
      for (const [fileName, read] of HOSTED_FILES) this.emitFile({ type: 'asset', fileName, source: read() })
    },
  }
}

/** Where the AI models are, for public/sw.js to store. Style transfer is missing because it keeps its own copy. */
const MODEL_FOLDERS = [
  `/${FACE_MESH_DIR}/`,
  `/${BACKGROUND_REMOVAL_DIR}/`,
  WEIGHTS_FOLDER,
  'https://storage.googleapis.com/tfjs-models/savedmodel/ssdlite_mobilenet_v2/',
  'https://cdn.jsdelivr.net/npm/@upscalerjs/',
  'https://unpkg.com/@upscalerjs/',
]

/** What pages may load and connect to. Vercel sends it; previews use the same one so that tests notice a missing address. */
const contentSecurityPolicy = JSON.parse(readFileSync(new URL('vercel.json', import.meta.url), 'utf8'))
  .headers[0].headers.find(({ key }) => key === 'Content-Security-Policy').value
/** Vite's own inline scripts and live reload, and the debug scripts of Vercel's statistics */
const developmentPolicy = contentSecurityPolicy
  .replace('script-src', "script-src 'unsafe-inline' https://va.vercel-scripts.com")
  .replace('connect-src', 'connect-src ws:')

export default defineConfig({
  plugins: [react(), hostedFiles(), backgroundRemovalWithoutEval(), offlineFiles({ onUse: /tensorflow|upscaler|background-removal|ort\.|\.wasm$/, models: MODEL_FOLDERS })],
  define: {
    'import.meta.env.VITE_FACE_MESH_DIR': JSON.stringify(FACE_MESH_DIR),
    'import.meta.env.VITE_BACKGROUND_REMOVAL_DIR': JSON.stringify(BACKGROUND_REMOVAL_DIR),
  },
  resolve: {
    alias: [
      // The build without WebGPU and WebGL: a tenth of the size, and it brings no second copy of the engine
      { find: /^onnxruntime-web(\/webgpu)?$/, replacement: path.join(engineSource, 'ort.wasm.min.mjs') },
    ],
  },
  preview: { headers: { 'Content-Security-Policy': contentSecurityPolicy } },
  server: {
    headers: { 'Content-Security-Policy': developmentPolicy },
    proxy: {
      '/proxy-style-models': {
        target: 'https://reiinakano.github.io',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/proxy-style-models/, ''),
      },
      '/proxy-tfjs-models': {
        target: 'https://storage.googleapis.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/proxy-tfjs-models/, ''),
      },
    },
  },
  build: {
    chunkSizeWarningLimit: 1500,
    minify: 'esbuild',
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Used by every lazy import. Left alone, it lands in a heavy chunk, which then loads at startup.
          if (id.includes('vite/preload-helper')) return 'preload'
          if (id.includes('@tensorflow')) return 'tensorflow'
          if (id.includes('@imgly')) return 'background-removal'
          if (id.includes('upscaler')) return 'upscaler'
        },
      },
    },
  },
  optimizeDeps: {
    exclude: ['@imgly/background-removal', 'onnxruntime-web', 'onnxruntime-web/webgpu'],
  },
})

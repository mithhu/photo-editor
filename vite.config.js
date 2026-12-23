import { createReadStream, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const faceMeshSource = path.dirname(createRequire(import.meta.url).resolve('@mediapipe/face_mesh/package.json'))
const faceMeshVersion = JSON.parse(readFileSync(path.join(faceMeshSource, 'package.json'), 'utf8')).version
/** The version is in the path so that public/sw.js can keep these files for good. */
const FACE_MESH_DIR = `mediapipe/face_mesh-${faceMeshVersion}`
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

/** Serves the face model from our own site, in development and in builds. */
function faceMeshAssets() {
  return {
    name: 'face-mesh-assets',
    configureServer(server) {
      server.middlewares.use(`/${FACE_MESH_DIR}`, (req, res, next) => {
        const name = (req.url ?? '').split('?')[0].slice(1)
        if (!FACE_MESH_FILES.includes(name)) return next()
        const type = { '.js': 'text/javascript', '.wasm': 'application/wasm' }[path.extname(name)]
        res.setHeader('Content-Type', type ?? 'application/octet-stream')
        res.setHeader('Cache-Control', 'max-age=3600')
        createReadStream(path.join(faceMeshSource, name)).pipe(res)
      })
    },
    generateBundle() {
      for (const name of FACE_MESH_FILES) {
        this.emitFile({ type: 'asset', fileName: `${FACE_MESH_DIR}/${name}`, source: readFileSync(path.join(faceMeshSource, name)) })
      }
    },
  }
}

export default defineConfig({
  plugins: [react(), faceMeshAssets()],
  define: { 'import.meta.env.VITE_FACE_MESH_DIR': JSON.stringify(FACE_MESH_DIR) },
  server: {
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
    exclude: ['@imgly/background-removal'],
  },
})

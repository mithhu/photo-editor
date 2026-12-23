/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Folder with the face model's files; set in vite.config.js */
  readonly VITE_FACE_MESH_DIR: string
  /** Folder with the background removal engine; set in vite.config.js */
  readonly VITE_BACKGROUND_REMOVAL_DIR: string
}

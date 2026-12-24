import { useRef, type ChangeEvent } from 'react'
import { MAX_FILE_SIZE } from '../utils/openPhoto'

interface ImageUploadProps {
  onFiles: (files: File[]) => void
  loading: boolean
}

/** Button to pick photos. Dropping and pasting work on the whole page (useIncomingPhotos). */
export function ImageUpload({ onFiles, loading }: ImageUploadProps): React.JSX.Element {
  const inputRef = useRef<HTMLInputElement>(null)

  return (
    <div
      className="has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-indigo-300 has-[:focus-visible]:outline-offset-2 relative border-2 border-dashed border-zinc-600 rounded-xl p-12 text-center cursor-pointer transition-colors hover:border-indigo-500/50 hover:bg-zinc-800/30"
      onClick={() => !loading && inputRef.current?.click()}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        aria-label="Choose photos to fix"
        disabled={loading}
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ''
          if (files.length > 0) onFiles(files)
        }}
      />
      <div className="text-zinc-400 text-4xl mb-3" aria-hidden>📷</div>
      <p className="text-zinc-300 text-lg">
        <span className="pointer-coarse:hidden">Drop, paste or click to fix your photos</span>
        <span className="hidden pointer-coarse:inline">Tap to choose your photos</span>
      </p>
      <p className="text-zinc-400 text-sm mt-1">One or many, up to {MAX_FILE_SIZE / (1024 * 1024)} MB each. They stay on your device.</p>
    </div>
  )
}

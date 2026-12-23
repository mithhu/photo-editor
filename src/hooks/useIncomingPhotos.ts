import { useEffect, useRef, useState } from 'react'
import { takesTyping } from '../state/shortcuts'

const hasFiles = (e: DragEvent): boolean => !!e.dataTransfer?.types.includes('Files')

/**
 * Photos dropped anywhere on the page or pasted. Returns true while files are
 * dragged over it. Pass null to accept nothing: a stray drop is then ignored,
 * where the browser would leave the page and lose what's open.
 */
export function useIncomingPhotos(onFiles: ((files: File[]) => void) | null): boolean {
  const [dragging, setDragging] = useState<boolean>(false)
  const onFilesRef = useRef(onFiles)
  useEffect(() => { onFilesRef.current = onFiles })

  useEffect(() => {
    // Browsers repeat dragover while files hover, and don't reliably report the end
    let timer: ReturnType<typeof setTimeout> | undefined
    const stop = (): void => {
      clearTimeout(timer)
      setDragging(false)
    }
    const handleOver = (e: DragEvent): void => {
      if (!hasFiles(e)) return
      e.preventDefault()
      setDragging(true)
      clearTimeout(timer)
      timer = setTimeout(stop, 600)
    }
    const handleDrop = (e: DragEvent): void => {
      stop()
      if (!hasFiles(e)) return
      e.preventDefault()
      const files = Array.from(e.dataTransfer?.files ?? [])
      if (files.length > 0) onFilesRef.current?.(files)
    }
    const handlePaste = (e: ClipboardEvent): void => {
      if (!onFilesRef.current || takesTyping(document.activeElement as HTMLElement | null)) return
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/') || !f.type)
      if (files.length === 0) return
      e.preventDefault()
      onFilesRef.current(files)
    }
    window.addEventListener('dragover', handleOver)
    window.addEventListener('drop', handleDrop)
    window.addEventListener('paste', handlePaste)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('dragover', handleOver)
      window.removeEventListener('drop', handleDrop)
      window.removeEventListener('paste', handlePaste)
    }
  }, [])

  return dragging && onFiles !== null
}

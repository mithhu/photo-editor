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
    // Moving between elements fires a leave for each enter
    let depth = 0
    const stop = (): void => {
      depth = 0
      setDragging(false)
    }
    const handleEnter = (e: DragEvent): void => {
      if (!hasFiles(e)) return
      depth++
      if (onFilesRef.current) setDragging(true)
    }
    const handleLeave = (e: DragEvent): void => {
      if (hasFiles(e) && --depth <= 0) stop()
    }
    const handleOver = (e: DragEvent): void => {
      if (hasFiles(e)) e.preventDefault()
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
    window.addEventListener('dragenter', handleEnter)
    window.addEventListener('dragleave', handleLeave)
    window.addEventListener('dragover', handleOver)
    window.addEventListener('drop', handleDrop)
    window.addEventListener('paste', handlePaste)
    return () => {
      window.removeEventListener('dragenter', handleEnter)
      window.removeEventListener('dragleave', handleLeave)
      window.removeEventListener('dragover', handleOver)
      window.removeEventListener('drop', handleDrop)
      window.removeEventListener('paste', handlePaste)
    }
  }, [])

  return dragging && onFiles !== null
}

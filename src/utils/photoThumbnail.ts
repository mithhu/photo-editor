const SIZE = 128

/** Small copy of the preview, as a data URL. Null while there is nothing on it yet. */
export function photoThumbnail(preview: HTMLCanvasElement | null): string | null {
  // The preview gets its size when it is first drawn
  if (!preview?.style.width || !preview.width || !preview.height) return null
  const scale = Math.min(1, SIZE / Math.max(preview.width, preview.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(preview.width * scale))
  canvas.height = Math.max(1, Math.round(preview.height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#18181b'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(preview, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.7)
}

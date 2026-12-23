const APP_URL: string = 'https://photosai.vercel.app'
const SHARE_TEXT: string = 'Check out my edit — made with PhotosAI'

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob: Blob | null) => {
      if (blob) resolve(blob)
      else reject(new Error('Failed to create blob from canvas'))
    }, 'image/png')
  })
}

/**
 * Call directly from a click handler: Safari only allows copying when the
 * ClipboardItem is created during the click, so the image may still be a promise.
 */
export async function copyImageToClipboard(image: Blob | Promise<Blob>): Promise<void> {
  await navigator.clipboard.write([
    new ClipboardItem({ 'image/png': Promise.resolve(image) }),
  ])
}

export function describeCopyError(err: unknown): string {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard) {
    return 'This browser cannot copy images. Export the photo instead.'
  }
  if (err instanceof Error && err.name === 'NotAllowedError') {
    return 'Your browser blocked copying. Allow clipboard access for this site, then try again.'
  }
  return 'The image could not be copied. Try again, or export the photo instead.'
}

/** The image must be ready before the click, or browsers may refuse to share it. */
export async function shareNative(image: Blob, filename: string = 'edited-photo.png'): Promise<void> {
  const file: File = new File([image], filename, { type: 'image/png' })
  if (!navigator.canShare?.({ files: [file] })) {
    throw new Error('Native sharing not supported')
  }
  await navigator.share({
    files: [file],
    title: 'PhotosAI',
    text: SHARE_TEXT,
  })
}

/** Null when the person simply closed the share sheet. */
export function describeShareError(err: unknown): string | null {
  if (err instanceof Error && err.name === 'AbortError') return null
  if (err instanceof Error && err.name === 'NotAllowedError') {
    return 'Your browser blocked sharing. Please press Share again.'
  }
  return 'This photo could not be shared. Try copying or exporting it instead.'
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url: string = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.download = filename
  link.href = url
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export function supportsNativeShare(): boolean {
  if (typeof navigator === 'undefined' || !navigator.share) return false
  try {
    const file = new File([''], 'test.png', { type: 'image/png' })
    return navigator.canShare?.({ files: [file] }) ?? false
  } catch {
    return false
  }
}

export function openTwitterShare(): void {
  const url: string = `https://twitter.com/intent/tweet?text=${encodeURIComponent(SHARE_TEXT)}&url=${encodeURIComponent(APP_URL)}`
  window.open(url, '_blank', 'noopener,noreferrer')
}

export function openFacebookShare(): void {
  const url: string = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(APP_URL)}`
  window.open(url, '_blank', 'noopener,noreferrer')
}

export function openWhatsAppShare(): void {
  const url: string = `https://wa.me/?text=${encodeURIComponent(`${SHARE_TEXT} ${APP_URL}`)}`
  window.open(url, '_blank', 'noopener,noreferrer')
}

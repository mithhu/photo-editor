import { isIOS } from '../render/limits'

export interface FileToSave {
  blob: Blob
  name: string
}

/**
 * Saves finished photos. On an iPhone or iPad this opens the share sheet, whose "Save
 * Image" puts them in the photo library; a download would hide them in Files. Returns
 * false if the person closed the sheet.
 */
export async function saveFiles(files: FileToSave[]): Promise<boolean> {
  if (isIOS()) {
    const shared = { files: files.map(({ blob, name }) => new File([blob], name, { type: blob.type })) }
    if (navigator.canShare?.(shared)) {
      try {
        await navigator.share(shared)
        return true
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return false
        // Too many photos, or no permission: downloads still work
      }
    }
  }
  for (const [i, { blob, name }] of files.entries()) {
    // Browsers drop downloads that start at the same moment.
    if (i > 0) await new Promise((resolve) => setTimeout(resolve, 200))
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = name
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }
  return true
}

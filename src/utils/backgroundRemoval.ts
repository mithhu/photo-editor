interface BackgroundRemovalProgress {
  key: string
  current: number
  total: number
  percent: number
}

export async function removeBackground(
  imageSrc: string,
  onProgress?: (progress: BackgroundRemovalProgress) => void
): Promise<string> {
  const config = {
    progress: (key: string, current: number, total: number) => {
      onProgress?.({ key, current, total, percent: total > 0 ? Math.round((current / total) * 100) : 0 })
    },
  }

  try {
    // Loaded on demand: a normal import puts the library in the first page load
    const { removeBackground: imglyRemoveBackground } = await import('@imgly/background-removal')
    const blob = await imglyRemoveBackground(imageSrc, config)
    return URL.createObjectURL(blob)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    throw new Error(`Background removal failed: ${message}`)
  }
}

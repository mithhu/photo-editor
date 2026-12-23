import { useCallback } from 'react'
import { aiJobs, useAiJobs } from '../state/aiJobs'
import { detectFaces, computePortraitCrop } from '../utils/faceCrop'
import { loadPhoto } from '../utils/photoCanvas'
import type { EditState } from '../types'

export function usePortraitCrop(
  imageSrc: string | null,
  onApplyChange: (updater: ((prev: EditState) => EditState) | Partial<EditState>) => void
): {
  handlePortraitCrop: () => void
  loading: boolean
  /** This or another AI tool is working on the photo */
  busy: boolean
  error: string | null
} {
  const { running, outcome } = useAiJobs()

  const handlePortraitCrop = useCallback(() => {
    if (!imageSrc) return
    void aiJobs.run(
      'portrait-crop',
      async () => {
        const img = await loadPhoto(imageSrc)
        const faces = await detectFaces(img, imageSrc)
        if (faces.length === 0) throw new Error('No faces found, so the crop was not changed')
        return { crop: computePortraitCrop(faces, img.naturalWidth, img.naturalHeight), count: faces.length }
      },
      ({ crop, count }) => {
        if (crop) onApplyChange((s) => ({ ...s, customCrop: crop, cropRatio: 'custom' }))
        return `${count} face${count !== 1 ? 's' : ''} detected — crop applied`
      },
    )
  }, [imageSrc, onApplyChange])

  return {
    handlePortraitCrop,
    loading: running?.kind === 'portrait-crop',
    busy: running !== null,
    error: outcome?.kind === 'portrait-crop' && outcome.failed ? outcome.message : null,
  }
}

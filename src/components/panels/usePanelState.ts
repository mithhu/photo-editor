import { useCallback, useEffect, useState, type ChangeEvent, type RefObject } from 'react'
import { useExposureSuggestions } from '../../hooks/useExposureSuggestions'
import { useFilterPreviews } from '../../hooks/useFilterPreviews'
import { usePortraitCrop } from '../../hooks/usePortraitCrop'
import { parseCubeLUT } from '../../utils/lutParser'
import type { ApplyChange } from './types'

export interface ImageDims {
  w: number
  h: number
}

/**
 * State behind the panels that isn't part of the edit itself. It lives in the
 * layout component so it survives when the mobile tray unmounts a panel on tab change.
 */
export function usePanelState(imageSrc: string | null, canvasRef: RefObject<HTMLCanvasElement | null>, applyChange: ApplyChange) {
  const [expandedTextId, setExpandedTextId] = useState<string | null>(null)
  const [filterCategory, setFilterCategory] = useState<string>('popular')
  const [filmCategory, setFilmCategory] = useState<string>('classic')
  const [imageDims, setImageDims] = useState<ImageDims | null>(null)
  const [lutError, setLutError] = useState<string | null>(null)
  const filterPreviews = useFilterPreviews(imageSrc)
  const exposure = useExposureSuggestions(canvasRef)
  const portraitCrop = usePortraitCrop(imageSrc, applyChange)

  useEffect(() => {
    if (!imageSrc) return
    const img = new Image()
    img.onload = () => setImageDims({ w: img.naturalWidth, h: img.naturalHeight })
    img.src = imageSrc
  }, [imageSrc])

  const handleLutImport = useCallback((e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setLutError(null)
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const parsed = parseCubeLUT(reader.result as string)
        applyChange({ lut: parsed, lutName: file.name })
      } catch (err) {
        setLutError((err as Error).message)
      }
    }
    reader.readAsText(file)
    // Lets the same file be picked again
    e.target.value = ''
  }, [applyChange])

  return {
    expandedTextId,
    setExpandedTextId,
    filterCategory,
    setFilterCategory,
    filmCategory,
    setFilmCategory,
    imageDims,
    filterPreviews,
    exposure,
    portraitCrop,
    lut: { error: lutError, handleImport: handleLutImport },
  }
}

export type PanelState = ReturnType<typeof usePanelState>

import { useCallback, useEffect, useRef, useState } from 'react'
import { getExposureSuggestions, type ExposureSuggestion } from '../utils/exposureSuggestions'

export function useExposureSuggestions(imageSrc: string | null, getUnedited: () => Promise<HTMLCanvasElement>): {
  /** Null until the photo has been analysed */
  suggestions: ExposureSuggestion[] | null
  loading: boolean
  analyze: () => void
} {
  const [suggestions, setSuggestions] = useState<ExposureSuggestion[] | null>(null)
  const [loading, setLoading] = useState<boolean>(false)
  const runRef = useRef<number>(0)

  // Another photo needs its own advice
  useEffect(() => () => {
    runRef.current++
    setSuggestions(null)
    setLoading(false)
  }, [imageSrc])

  const analyze = useCallback(async (): Promise<void> => {
    const run = ++runRef.current
    setLoading(true)
    let results: ExposureSuggestion[] | null = null
    try {
      results = getExposureSuggestions(await getUnedited())
    } catch { /* The button comes back, to try again */ }
    if (run !== runRef.current) return
    setSuggestions(results)
    setLoading(false)
  }, [getUnedited])

  return { suggestions, loading, analyze: () => void analyze() }
}

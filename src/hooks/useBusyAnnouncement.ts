import { useEffect, useRef } from 'react'
import { announce } from '../utils/announce'

const START_DELAY = 1000
const DONE_DELAY = 500

/**
 * Announce slow work on the photo and when it is finished. Dragging a slider starts
 * and stops it many times, so short runs and short breaks are left out.
 */
export function useBusyAnnouncement(busy: boolean): void {
  const announcedRef = useRef<boolean>(false)

  useEffect(() => {
    if (busy === announcedRef.current) return
    const timer = setTimeout(() => {
      announcedRef.current = busy
      announce(busy ? 'Working on your photo' : 'Photo updated')
    }, busy ? START_DELAY : DONE_DELAY)
    return () => clearTimeout(timer)
  }, [busy])
}

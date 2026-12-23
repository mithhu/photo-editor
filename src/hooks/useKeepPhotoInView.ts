import { useLayoutEffect, type RefObject } from 'react'
import { fitAboveCover } from '../utils/photoFit'

/**
 * While the phone sheet is open, move the photo into the space above it. This only
 * changes how the preview is shown (`.photo-stage` in index.css). Resizing the
 * preview instead would change the size of text and frames on the photo.
 */
export function useKeepPhotoInView(sheetRef: RefObject<HTMLElement | null>, isOpen: boolean, canvasRef: RefObject<HTMLCanvasElement | null>): void {
  useLayoutEffect(() => {
    const sheet = sheetRef.current
    const canvas = canvasRef.current
    const stage = canvas?.closest<HTMLElement>('.photo-stage')
    const area = stage?.parentElement
    if (!isOpen || !sheet || !canvas || !stage || !area) return
    const update = (): void => {
      const style = getComputedStyle(area)
      const space = area.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
      const { scale, lift } = fitAboveCover(space, sheet.offsetHeight, canvas.offsetHeight)
      stage.style.setProperty('--photo-scale', String(scale))
      stage.style.setProperty('--photo-lift', `${-lift}px`)
    }
    const observer = new ResizeObserver(update)
    for (const el of [sheet, canvas, area]) observer.observe(el)
    update()
    return () => {
      observer.disconnect()
      stage.style.removeProperty('--photo-scale')
      stage.style.removeProperty('--photo-lift')
    }
  }, [sheetRef, isOpen, canvasRef])
}

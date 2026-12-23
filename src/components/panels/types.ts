import type { RefObject } from 'react'
import type { ApplyOptions } from '../../hooks/useEditHistory'
import type { EditState, FaceKeypoint, RetouchOp, SelectionCommand } from '../../types'

export type EditUpdater = ((prev: EditState) => EditState) | Partial<EditState>
export type ApplyChange = (updater: EditUpdater, options?: ApplyOptions) => void

/**
 * Only the wand gets the selection mask. It has an entry per pixel, and React's
 * development build walks through every changed prop, which froze the editor for
 * seconds when all panels received it.
 */
export type PanelEditState = Omit<EditState, 'selectionMask'>

/** What every edit control needs. `compact` selects the mobile tray sizing. */
export interface PanelProps {
  editState: PanelEditState
  /** One undo step per call: for buttons and toggles */
  applyChange: ApplyChange
  /** One undo step per burst of changes to a single EditState number */
  applySliderChange: (key: string, value: number) => void
  /** One undo step per burst of any other changes: nested sliders, colour pickers, typing */
  applyNestedSliderChange: (updater: EditUpdater) => void
  compact?: boolean
}

/** Props App passes to both the desktop sidebar and the mobile tray */
export interface EditorPanelsProps extends Omit<PanelProps, 'editState' | 'compact'> {
  editState: EditState
  beautyProcessing: boolean
  /** Empty when the photo has no face, null when that is not known (yet) */
  faceKeypoints: FaceKeypoint[] | null
  onAddText: () => void
  imageSrc: string | null
  /** `baked`: the retouching the new photo already contains. False when it was not used. */
  onImageReplace: (src: string, baked: readonly RetouchOp[]) => boolean
  canvasRef: RefObject<HTMLCanvasElement | null>
  /** The open photo in its current crop, without any other edit */
  getUnedited: () => Promise<HTMLCanvasElement>
  onEditSelection: (op: SelectionCommand) => void
  onApplyChange: ApplyChange
}

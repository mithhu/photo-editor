import type { ReactNode } from 'react'
import type { EditState } from '../../types'

interface DrawingTool {
  id: NonNullable<EditState['drawingMode']>
  label: string
  /** Contents of a 24x24 outline icon */
  icon: ReactNode
  /** The mobile tray shows this emoji in place of the label */
  compactIcon?: string
  compactTitle?: string
  /** State to clear whenever the tool is switched on or off */
  clears?: Partial<EditState>
}

export const DRAWING_TOOLS: DrawingTool[] = [
  {
    id: 'brush',
    label: 'Brush',
    icon: (
      <>
        <path d="M18.37 2.63a2.12 2.12 0 013 3L14 13l-4 1 1-4z" />
        <path d="M9 14.5A3.5 3.5 0 005 18c-1 0-2 1.2-2 2 1.7 0 3-.5 4-1.5a3.5 3.5 0 002-4" />
      </>
    ),
  },
  {
    id: 'eraser',
    label: 'Eraser',
    icon: (
      <>
        <path d="M20 20H7L3 16a1 1 0 010-1.4l9.6-9.6a1 1 0 011.4 0l7 7a1 1 0 010 1.4L15.4 19" />
        <path d="M6.5 13.5L13 7" />
      </>
    ),
  },
  {
    id: 'heal',
    label: 'Heal',
    icon: (
      <>
        <path d="M17.7 3.3a2.4 2.4 0 013 3l-8.4 8.4a2 2 0 01-1 .5l-3.3.8.8-3.3a2 2 0 01.5-1z" />
        <circle cx="9" cy="15" r="0.5" fill="currentColor" />
        <circle cx="12" cy="12" r="0.5" fill="currentColor" />
        <circle cx="15" cy="9" r="0.5" fill="currentColor" />
      </>
    ),
    clears: { healSource: null },
  },
  {
    id: 'remove',
    label: 'Remove',
    icon: (
      <>
        <circle cx="12" cy="12" r="9" strokeDasharray="3 3" />
        <path d="M9 9l6 6M15 9l-6 6" />
      </>
    ),
  },
  {
    id: 'blur',
    label: 'Blur',
    icon: (
      <>
        <circle cx="12" cy="12" r="3" opacity="0.7" />
        <circle cx="12" cy="12" r="6" opacity="0.4" />
        <circle cx="12" cy="12" r="9" opacity="0.2" />
      </>
    ),
  },
  {
    id: 'picker',
    label: 'Pick',
    icon: (
      <>
        <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
    compactIcon: '💧',
    compactTitle: 'Pick color',
  },
  {
    id: 'wand',
    label: 'Wand',
    icon: (
      <>
        <path d="M15 4l-1 1 5 5 1-1a2.12 2.12 0 00-3-3l-2-2z" />
        <path d="M14 5L3 16l2 2 1 3 3 0 11-11z" />
        <path d="M9 9l0.01 0M12 6l0.01 0M6 12l0.01 0" />
      </>
    ),
    compactIcon: '🪄',
    compactTitle: 'Magic wand',
    clears: { selectionMask: null, selectionSize: null },
  },
]

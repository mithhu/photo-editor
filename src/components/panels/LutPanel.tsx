import { useRef } from 'react'
import { actionClass, ERROR_BOX } from './panelUtils'
import type { PanelProps } from './types'
import type { PanelState } from './usePanelState'

interface LutPanelProps extends PanelProps {
  lut: PanelState['lut']
}

export function LutPanel({ editState, applyChange, lut, compact }: LutPanelProps) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const openPicker = () => inputRef.current?.click()

  return (
    <>
      <input ref={inputRef} type="file" accept=".cube" aria-label="Choose a .cube file" onChange={lut.handleImport} className="hidden" />
      {editState.lutName ? (
        <div className={compact ? 'space-y-2' : 'space-y-3'}>
          <div className={`flex items-center gap-2 bg-zinc-800/60 rounded-lg border border-zinc-700/50 ${compact ? 'p-2' : 'p-2.5'}`}>
            <span className="text-xs text-indigo-400 font-mono truncate flex-1">{editState.lutName}</span>
            <button
              aria-label="Clear color grading file"
              onClick={() => applyChange({ lut: null, lutName: null })}
              className="text-xs text-red-400 hover:text-red-300 shrink-0"
            >
              Clear
            </button>
          </div>
          <button onClick={openPicker} className={`w-full ${actionClass(compact)}`}>
            Replace .cube
          </button>
        </div>
      ) : (
        <button
          onClick={openPicker}
          className={`w-full bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-400 border border-indigo-500/30 rounded-lg ${
            compact ? 'py-2 text-xs' : 'py-2.5 text-sm transition-colors'
          }`}
        >
          Import .cube File
        </button>
      )}
      {lut.error && <div role="alert" className={ERROR_BOX}>{lut.error}</div>}
    </>
  )
}

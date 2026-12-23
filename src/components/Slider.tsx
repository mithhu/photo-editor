import React, { useId, useRef } from 'react'

interface SliderProps {
  label: string
  /** Full name for screen readers, when the visible label is short or repeated */
  name?: string
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  step?: number
  defaultValue?: number
  unit?: '%' | 'px' | 'deg' | 'raw'
  disabled?: boolean
}

export function Slider({ label, name, value, onChange, min = 0, max = 2, step = 0.01, defaultValue, unit, disabled }: SliderProps) {
  const isRawUnit = unit === '%' || unit === 'px' || unit === 'deg' || unit === 'raw'
  const isIntegerRange = step >= 1 && max > 2
  const defaultVal = defaultValue ?? (isRawUnit || isIntegerRange ? min : (min + max) / 2)
  const isSigned = min < 0

  let displayValue: string
  if (unit === 'px') {
    displayValue = `${Math.round(value)}px`
  } else if (unit === 'deg') {
    displayValue = `${Math.round(value)}°`
  } else if (unit === '%') {
    displayValue = `${Math.round(value)}%`
  } else if (unit === 'raw') {
    const rv = Math.round(value)
    displayValue = isSigned && rv > 0 ? `+${rv}` : `${rv}`
  } else if (isIntegerRange) {
    displayValue = `${Math.round(value)}`
  } else if (isSigned) {
    displayValue = `${value >= 0 ? '+' : ''}${(value * 100).toFixed(0)}`
  } else {
    displayValue = `${(value * 100).toFixed(0)}%`
  }
  const showReset = value !== defaultVal
  const labelId = useId()
  const inputRef = useRef<HTMLInputElement>(null)

  const handleReset = (): void => {
    onChange(defaultVal)
    // The button goes away once the value is back to normal
    inputRef.current?.focus()
  }

  return (
    <div className="space-y-1">
      <div className="flex justify-between items-center text-sm">
        <span id={labelId} className="text-zinc-400">{label}</span>
        <span className="flex items-center">
          <span className="text-zinc-300 tabular-nums">{displayValue}</span>
          {showReset && (
            <button
              type="button"
              onClick={handleReset}
              aria-label={`Reset ${name ?? label}`}
              className="text-zinc-500 hover:text-indigo-400 text-xs ml-1 pointer-coarse:-my-3 pointer-coarse:py-3 pointer-coarse:px-3 pointer-coarse:-mr-3"
              title="Reset"
            >
              ↺
            </button>
          )}
        </span>
      </div>
      <input
        ref={inputRef}
        type="range"
        aria-label={name}
        aria-labelledby={name ? undefined : labelId}
        aria-valuetext={displayValue}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(parseFloat(e.target.value))}
        className={`w-full h-2 bg-zinc-700 rounded-lg appearance-none accent-indigo-500 ${disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`}
      />
    </div>
  )
}

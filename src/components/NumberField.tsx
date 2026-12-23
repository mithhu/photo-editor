import { useState, type ChangeEvent, type InputHTMLAttributes } from 'react'
import { settledNumber, usableNumber, type NumberRange } from '../utils/numberDraft'

type PassedOn = Pick<InputHTMLAttributes<HTMLInputElement>, 'id' | 'className' | 'placeholder' | 'aria-label' | 'onFocus'>

interface NumberFieldProps extends NumberRange, PassedOn {
  /** Null shows the placeholder */
  value: number | null
  /** Called with every allowed number while typing, and with the closest one when typing ends */
  onChange: (value: number) => void
  /** Called when the field is emptied or set to 0. Without it, leaving an empty field brings the number back. */
  onClear?: () => void
}

const meansNothing = (text: string): boolean => Number(text) === 0

/** Whole number that can be cleared and typed freely: the text is only corrected once the person is done */
export function NumberField({ value, min, max, onChange, onClear, ...input }: NumberFieldProps): React.JSX.Element {
  const [draft, setDraft] = useState<string | null>(null)

  const handleChange = (e: ChangeEvent<HTMLInputElement>): void => {
    const text = e.target.value
    setDraft(text)
    const next = usableNumber(text, { min, max })
    if (next !== null) {
      if (next !== value) onChange(next)
    } else if (meansNothing(text) && !e.target.validity.badInput) {
      onClear?.()
    }
  }

  const settle = (): void => {
    if (draft === null) return
    if (onClear && meansNothing(draft)) {
      setDraft(null)
      return
    }
    const next = settledNumber(draft, { min, max })
    if (next !== null && next !== value) onChange(next)
    setDraft(null)
  }

  return (
    <input
      {...input}
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      value={draft ?? value ?? ''}
      onChange={handleChange}
      onBlur={settle}
      onKeyDown={(e) => { if (e.key === 'Enter') settle() }}
    />
  )
}

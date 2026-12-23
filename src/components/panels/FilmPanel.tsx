import { FILM_EMULATIONS } from '../../utils/filmEmulation'
import { Slider } from '../Slider'
import { CategoryChips } from './CategoryChips'
import { FILM_CATEGORIES } from './config'
import { OptionButton } from './OptionButton'
import { PILL_ROW } from './panelUtils'
import type { PanelProps } from './types'

interface FilmPanelProps extends PanelProps {
  category: string
  onCategoryChange: (category: string) => void
}

export function FilmPanel({ editState, applyChange, applySliderChange, category, onCategoryChange, compact }: FilmPanelProps) {
  const { filmEmulation, filmIntensity, filmGrain } = editState

  return (
    <>
      <CategoryChips label="Film categories" categories={FILM_CATEGORIES} active={category} onSelect={onCategoryChange} compact={compact} />
      <div role="group" aria-label="Film" className={compact ? PILL_ROW : 'grid grid-cols-3 gap-2 mb-3'}>
        <OptionButton
          active={!filmEmulation}
          compact={compact}
          className="py-2 px-3 text-xs rounded-lg"
          onClick={() => applyChange({ filmEmulation: null, filmGrain: 0 })}
        >
          None
        </OptionButton>
        {FILM_EMULATIONS.filter((em) => em.category === category).map((em) => (
          <OptionButton
            key={em.id}
            active={filmEmulation === em.id}
            compact={compact}
            className="py-2 px-2 text-xs rounded-lg"
            title={em.description}
            onClick={() => applyChange({ filmEmulation: em.id, filmGrain: em.id === 'koji' ? 0.06 : filmGrain || 0 })}
          >
            {em.name}
          </OptionButton>
        ))}
      </div>
      {filmEmulation && (
        <div className={compact ? 'mt-2 space-y-2' : 'space-y-3'}>
          <Slider label="Intensity" value={filmIntensity ?? 1} onChange={(v: number) => applySliderChange('filmIntensity', v)} min={0.1} max={1} step={0.05} defaultValue={1} />
          <Slider label={compact ? 'Grain' : 'Film Grain'} value={filmGrain ?? 0} onChange={(v: number) => applySliderChange('filmGrain', v)} min={0} max={0.3} step={0.01} defaultValue={0} />
        </div>
      )}
    </>
  )
}

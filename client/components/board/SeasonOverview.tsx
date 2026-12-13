import { useState } from 'react'
import { t, type Locale } from '../../../shared/i18n'
import { resolveEncyclopediaText } from '../../../shared/projections/card-encyclopedia-text'
import { seasonBoardAdjustments, seasonBoardNotes, seasonDisplay } from '../../../shared/projections/season-display'
import type { SeasonId } from '../../../shared/seasons/types'
import { SeasonActionBody, SeasonIconRow } from './SeasonBoardPieces'
import { seasonConditions } from './landscape/sites'

const calendarOrder: SeasonId[] = ['winter', 'spring', 'summer', 'autumn']

type SeasonProps = { locale: Locale; season: SeasonId }

function SeasonChanges({ locale, season, showFishingRule = true }: SeasonProps & { showFishingRule?: boolean }) {
  const adjustments = seasonBoardAdjustments.filter(item => item.season === season)
  return (
    <span className="season-changes">
      {adjustments.map(({ id, accumulation, descriptionKey, items }) => {
        if (accumulation) {
          const label = items.map(item => `${item.text} ${t(locale, `resources.${item.token.toLowerCase()}`)}`).join(t(locale, 'ui.listSeparator'))
          return (
            <span className="season-changes__stock" key={id} role="img" aria-label={label} title={label}>
              <span className="seasons-board__accumulation-arrow" aria-hidden="true" />
              <SeasonIconRow items={items} />
            </span>
          )
        }
        return descriptionKey ? <span key={id}>{t(locale, descriptionKey)}</span> : null
      })}
      {seasonBoardNotes.filter(note => note.season === season).map(note => {
        if (note.id === 'winter-fishing' && !showFishingRule) return null
        return <span key={note.id}>{resolveEncyclopediaText(note.text, (key, params) => t(locale, key, params))}</span>
      })}
    </span>
  )
}

export function CurrentSeason({ onJump, currentRound, ...props }: SeasonProps & { currentRound: number; onJump: () => void }) {
  const { locale, season } = props
  return (
    <button type="button" className="season-brief" data-season-color={season} onClick={onJump}
      title={t(locale, 'ui.seasons.board')}>
      <strong>{t(locale, seasonDisplay[season].nameKey)}</strong>
      <SeasonChanges {...props} showFishingRule={seasonConditions(season, currentRound).frozen} />
      <span className="season-brief__arrow" aria-hidden="true" />
    </button>
  )
}

export function SeasonReader({ locale, season: current }: SeasonProps) {
  const [season, setSeason] = useState(current)
  return (
    <div className="season-reader" data-season-color={season}>
      <div className="season-reader__seasons" role="group" aria-label={t(locale, 'ui.seasons.seasonStatus')}>
        {calendarOrder.map(id => (
          <button key={id} type="button" data-season-color={id}
            aria-current={id === current || undefined} aria-pressed={id === season}
            onClick={() => setSeason(id)}>
            {t(locale, seasonDisplay[id].nameKey)}
          </button>
        ))}
      </div>
      <div aria-live="polite" aria-atomic="true">
        <div className="season-reader__action">
          <strong>{t(locale, seasonDisplay[season].action.nameKey)}</strong>
          <SeasonActionBody key={season} locale={locale} season={season} />
        </div>
        <SeasonChanges locale={locale} season={season} />
      </div>
    </div>
  )
}

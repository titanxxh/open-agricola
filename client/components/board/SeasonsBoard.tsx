import { useRef } from 'react'
import type { Locale } from '../../../shared/i18n'
import { t } from '../../../shared/i18n'
import type { ActionSpace, PlayerState } from '../../../shared/contract/types'
import type { SeasonId, ThroughTheSeasonsState } from '../../../shared/seasons/types'
import { seasonActionIdBySeason } from '../../../shared/projections/season-actions'
import { seasonBoardAdjustments, seasonDisplay } from '../../../shared/projections/season-display'
import { useElementWidth } from '../../hooks/useElementWidth'
import { SeasonReader } from './SeasonOverview'
import { getPlayerDisplayName } from '../../utils/player-name'
import { GuestToken } from '../common/GuestToken'
import { getGuestMarkerLabel } from '../common/guestText'
import { SeasonIllustration, SeasonLandscape } from './landscape/SeasonLandscape'
import { seasonConditions } from './landscape/sites'
import { SeasonActionCard, SeasonAdjustment, SeasonBoardCopy, SeasonNotes } from './SeasonBoardPieces'

type Props = {
  locale: Locale
  throughTheSeasons: ThroughTheSeasonsState
  currentRound?: number
  seasonActions: ActionSpace[]
  players: PlayerState[]
  canTakeAction: (space: ActionSpace) => boolean
  isObservedSceneActive?: (space: ActionSpace) => boolean
  takeAction: (spaceId: string) => void
}

const seasonOrder: SeasonId[] = ['winter', 'spring', 'autumn', 'summer']

function SeasonGuide({ season, locale, current }: { season: SeasonId; locale: Locale; current: boolean }) {
  const adjustments = seasonBoardAdjustments.filter((item) => item.season === season)
  return (
    <div className={`seasons-board__guide seasons-board__guide--${season}${current ? ' is-current' : ''}`}>
      <div className="seasons-board__season">
        <SeasonBoardCopy id={`season-${season}`}>{t(locale, seasonDisplay[season].nameKey)}</SeasonBoardCopy>
        {adjustments.filter((item) => item.accumulation).map((item) => (
          <SeasonAdjustment key={item.id} locale={locale} adjustment={item} />
        ))}
      </div>
      <div className="seasons-board__rules">
        {adjustments.filter((item) => !item.accumulation).map((item) => (
          <SeasonAdjustment key={item.id} locale={locale} adjustment={item} />
        ))}
        <SeasonNotes locale={locale} season={season} />
      </div>
    </div>
  )
}

function SeasonSymbol({ season }: { season: SeasonId }) {
  return (
    <span className={`seasons-board__route-node seasons-board__route-node--${season}`}>
      <svg viewBox="0 0 32 32" fill="currentColor" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        {season === 'winter' && [0, 60, 120].map((angle) => (
          <path key={angle} d="M16 3v26M12 6l4 4 4-4M12 26l4-4 4 4" transform={`rotate(${angle} 16 16)`} fill="none" strokeWidth="2.3" />
        ))}
        {season === 'spring' && <>
          {[0, 72, 144, 216, 288].map((angle) => (
            <ellipse key={angle} cx="16" cy="9" rx="4.1" ry="6" transform={`rotate(${angle} 16 16)`} />
          ))}
          <circle cx="16" cy="16" r="4" fill="#ffcb5c" stroke="none" />
        </>}
        {season === 'summer' && <>
          <circle cx="16" cy="16" r="7" />
          {[0,45,90,135].map((angle) => (
            <path key={angle} d="M16 3v3M16 26v3" transform={`rotate(${angle} 16 16)`} strokeWidth="2.6" />
          ))}
        </>}
        {season === 'autumn' && <>
          <path d="M7 23Q1 11 26 4Q26 25 10 25L4 29Z" />
          <path d="M7 25L21 11M12 20L13 14M16 16L21 16" fill="none" stroke="#d57935" strokeWidth="1.8" />
        </>}
      </svg>
    </span>
  )
}

export const SeasonsBoard = ({
  locale,
  throughTheSeasons,
  currentRound = 1,
  seasonActions,
  players,
  canTakeAction,
  isObservedSceneActive,
  takeAction,
}: Props) => {
  const actionById = new Map(seasonActions.map((action) => [action.id, action]))
  const playerById = new Map(players.map((player) => [player.id, player]))
  const currentSeason = throughTheSeasons.currentSeason
  const map = useRef<HTMLDivElement>(null)
  const width = useElementWidth(map, true)
  const compact = width !== undefined && width < 700

  return (
    <section className="seasons-board" aria-label={t(locale, 'ui.seasons.board')}>
      <h2 className="seasons-board__title">{t(locale, 'ui.seasons.board')}</h2>
      <div ref={map} className="seasons-board__map" data-board-art="clean-background" data-compact={compact || undefined}>
        <SeasonLandscape compact={compact} frozen={seasonConditions('winter', currentRound).frozen} />
        {seasonOrder.map((season) => <SeasonGuide key={season} season={season} locale={locale} current={season === currentSeason} />)}
        <div className="seasons-board__route" aria-hidden="true">
          {seasonOrder.map((season) => <SeasonSymbol key={season} season={season} />)}
          <span className="seasons-board__route-arrow seasons-board__route-arrow--winter-spring">➜</span>
          <span className="seasons-board__route-arrow seasons-board__route-arrow--spring-summer">➜</span>
          <span className="seasons-board__route-arrow seasons-board__route-arrow--summer-autumn">➜</span>
          <span className="seasons-board__route-arrow seasons-board__route-arrow--autumn-winter">➜</span>
        </div>
        <div className={`seasons-board__token seasons-board__token--${currentSeason}`} aria-hidden="true">
          {t(locale, `ui.seasons.token.${currentSeason}`)}
        </div>
        {seasonOrder.map((season) => {
          const action = actionById.get(seasonActionIdBySeason[season])
          const seasonName = t(locale, seasonDisplay[season].nameKey)
          const actionName = action ? t(locale, action.nameKey) : t(locale, 'ui.seasons.missingAction')
          const isCurrent = currentSeason === season
          const occupantRef = action?.takenBy[0]
          const occupant = occupantRef ? playerById.get(occupantRef.playerId) : undefined
          const occupantName = occupant
            ? getPlayerDisplayName(locale, occupant.name, players.indexOf(occupant), occupant.nameIsDefault)
            : undefined
          const occupantLabel = occupant && occupantRef?.guest && occupantName !== undefined
            ? getGuestMarkerLabel(locale, occupantName, occupant.guests, occupantRef.workerId)
            : occupantName
          const occupyingWorker = occupant?.workers.find(worker => worker.id === occupantRef?.workerId)
          const isOccupied = !!occupantRef
          const available = !!action && !isOccupied && canTakeAction(action)
          const sceneActive = available || (isCurrent && !!action && !!isObservedSceneActive?.(action))
          const status = isOccupied ? 'occupied' : available ? 'current' : 'locked'
          const stateLabel = isCurrent ? t(locale, 'ui.seasons.current') : t(locale, 'ui.seasons.inactive')
          const availabilityLabel = available ? t(locale, 'ui.seasons.available') : t(locale, 'ui.seasons.disabled')
          return (
            <button
              key={season}
              type="button"
              className={`seasons-board__space-button seasons-board__space-button--${season}${isCurrent ? ' is-current' : ''}`}
              disabled={!available}
              aria-label={`${seasonName} ${actionName} ${stateLabel} ${availabilityLabel}`}
              title={`${seasonName}: ${actionName}`}
              data-season-status={status}
              data-scene-active={sceneActive || undefined}
              data-season={season}
              onClick={() => {
                if (action && available) takeAction(action.id)
              }}
            >
              <SeasonActionCard locale={locale} season={season} actionName={actionName}>
                <SeasonIllustration season={season} disabled={!sceneActive} />
              </SeasonActionCard>
              <span className="seasons-board__badge">
                {isOccupied ? t(locale, 'ui.seasons.occupied') : available ? t(locale, 'ui.seasons.open') : t(locale, 'ui.seasons.locked')}
              </span>
              {occupant ? (
                <span className="seasons-board__worker" data-player-color={occupant.color}
                  role="img" aria-label={occupantLabel} title={occupantLabel}>
                  {occupantRef?.guest
                    ? <GuestToken color={occupant.color} />
                    : <span className={`action-farmer action-farmer-${occupant.color}${occupyingWorker?.isNewborn ? ' child' : ''}`}
                      aria-hidden="true" />}
                </span>
              ) : null}
            </button>
          )
        })}
      </div>
      {compact && <SeasonReader key={currentSeason} locale={locale} season={currentSeason} />}
    </section>
  )
}

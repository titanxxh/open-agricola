import type { TeamConfiguration, TeamScoreSummary } from '../../../shared/contract/team'
import './team-scoring.css'
import { type ReactNode, useState } from 'react'
import type { Locale } from '../../../shared/i18n'
import { t } from '../../../shared/i18n'
import type {
  PlayerScoreSummary,
  ScoreCategoryResult,
  ScoreEntry,
} from '../../../shared/domain'
import type {
  PlayerState,
  PlayerStats,
  Resource,
} from '../../../shared/contract/types'
import type { SoloHandGroupKind, SoloHandSelectionState } from '../../../shared/contract/solo-hand-selection'
import { getCardDisplayName } from '../common/cardText'
import { ResourceLine } from '../common/ResourceLine'
import { resolveCardRef } from './card-reference'
import { LogCardLink } from './LogParts'
import { formatScore as formatScoreValue } from '../../utils/format-score'
import { getPlayerDisplayName } from '../../utils/player-name'

type Props = {
  locale: Locale
  scores: PlayerScoreSummary[]
  teamScores?: TeamScoreSummary[]
  teamConfiguration?: TeamConfiguration
  players: PlayerState[]
  onClose: () => void
  showDraftHistory?: boolean
  completionActions?: ReactNode
  startingHandSelection?: SoloHandSelectionState | null
}

type Tab = 'score' | 'stats' | 'draft'

const categoryOrder: ScoreCategoryResult['key'][] = [
  'fields',
  'pastures',
  'grains',
  'vegetables',
  'fruits',
  'fruitTrees',
  'canals',
  'sheeps',
  'boars',
  'cattles',
  'horses',
  'empty',
  'stables',
  'clayRooms',
  'stoneRooms',
  'farmers',
  'cards',
  'parentCards',
  'cardBonusVp',
  'beggings',
]

const irrigationCategories: ReadonlySet<ScoreCategoryResult['key']> = new Set(['fruits', 'fruitTrees', 'canals'])

const categoryLabelKey: Record<ScoreCategoryResult['key'], string> = {
  fields: 'ui.scoringFields',
  pastures: 'ui.scoringPastures',
  grains: 'ui.scoringGrains',
  vegetables: 'ui.scoringVegetables',
  fruits: 'ui.scoringFruits',
  fruitTrees: 'ui.scoringFruitTrees',
  canals: 'ui.scoringCanals',
  sheeps: 'ui.scoringSheeps',
  boars: 'ui.scoringBoars',
  cattles: 'ui.scoringCattles',
  horses: 'ui.scoringHorses',
  empty: 'ui.scoringEmpty',
  stables: 'ui.scoringStables',
  clayRooms: 'ui.scoringClayRooms',
  stoneRooms: 'ui.scoringStoneRooms',
  farmers: 'ui.scoringFarmers',
  cards: 'ui.scoringCards',
  parentCards: 'ui.scoringParentCards',
  cardBonusVp: 'ui.scoringCardsBonus',
  beggings: 'ui.scoringBeggings',
}

const formatScore = (value: number) =>
  formatScoreValue(value, true)

type ScoringRow =
  | { id: string; type: 'category'; key: ScoreCategoryResult['key'] }
  | { id: string; type: 'card'; cardId: string; cardType: 'major' | 'minor' | 'occupation' }
  | { id: string; type: 'parentCard'; cardId: string }
  | { id: string; type: 'cardBonus'; cardId: string; cardType?: 'major' | 'minor' | 'occupation' }
  | { id: string; type: 'marker'; marker: Extract<ScoreEntry, { type: 'marker' }> }
  | { id: string; type: 'total' }

const renderCardChildLabel = (
  locale: Locale,
  cardId: string,
  cardType?: 'major' | 'minor' | 'occupation',
  preferResolvedName = false,
) => {
  const fallbackName = getCardDisplayName(locale, cardId)
  const typedCardRef = cardType
    ? { id: cardId, type: cardType, name: fallbackName }
    : null
  const resolvedCardRef = resolveCardRef(locale, cardId)
  const cardRef = preferResolvedName
    ? resolvedCardRef ?? typedCardRef
    : typedCardRef ?? resolvedCardRef
  const label = preferResolvedName ? cardRef?.name ?? fallbackName : fallbackName

  return (
    <span className="scoring-card-label">
      {'· '}
      {cardRef ? (
        <LogCardLink locale={locale} cardRef={cardRef}>
          {label}
        </LogCardLink>
      ) : (
        label
      )}
    </span>
  )
}

const renderMarkerLabel = (locale: Locale, marker: Extract<ScoreEntry, { type: 'marker' }>) => {
  const label = marker.labelKey ? t(locale, marker.labelKey) : marker.label
  const cardRef = resolveCardRef(locale, marker.cardId)
  return <span className="scoring-card-label">{'· '}{cardRef
    ? <LogCardLink locale={locale} cardRef={cardRef}>{label}</LogCardLink>
    : label}</span>
}

export const ScoringPad = ({ locale, scores, teamScores, teamConfiguration, players, onClose, showDraftHistory = false, completionActions, startingHandSelection }: Props) => {
  const [activeTab, setActiveTab] = useState<Tab>('score')
  const scoredKeys = new Set(scores.flatMap(({ categories }) => categories.map(({ key }) => key)))
  const categoryRows: ScoringRow[] = categoryOrder.filter(key => !irrigationCategories.has(key) || scoredKeys.has(key)).map((key) => ({
    id: `cat-${key}`,
    type: 'category',
    key,
  }))

  const cardRows: ScoringRow[] = []
  const parentCardRows: ScoringRow[] = []
  const cardBonusRows: ScoringRow[] = []
  const markerRows = new Map<string, ScoringRow>()
  const cardMap = new Map<string, 'major' | 'minor' | 'occupation'>()
  const parentCardIds = new Set<string>()
  const cardBonusMap = new Map<string, 'major' | 'minor' | 'occupation' | undefined>()

  scores.forEach((player) => {
    const cardsCategory = player.categories.find((item) => item.key === 'cards')
    cardsCategory?.entries.forEach((entry) => {
      if (entry.type === 'card' && (entry.score !== 0 || entry.pledgedBy)) {
        cardMap.set(entry.cardId, entry.cardType)
      }
    })
    const parentCardsCategory = player.categories.find((item) => item.key === 'parentCards')
    parentCardsCategory?.entries.forEach((entry) => {
      if (entry.type === 'parentCard' && entry.score !== 0) {
        parentCardIds.add(entry.cardId)
      }
    })
    const bonusCategory = player.categories.find((item) => item.key === 'cardBonusVp')
    bonusCategory?.entries.forEach((entry) => {
      if (entry.type === 'bonus' && entry.score !== 0) {
        cardBonusMap.set(entry.cardId, entry.cardType)
      }
      if (entry.type === 'marker' && entry.score !== 0) {
        const id = `marker-${entry.cardId}-${entry.markerId}`
        markerRows.set(id, { id, type: 'marker', marker: entry })
      }
    })
  })

  Array.from(cardMap.entries()).forEach(([cardId, cardType]) => {
    cardRows.push({ id: `card-${cardId}`, type: 'card', cardId, cardType })
  })
  Array.from(parentCardIds).forEach((cardId) => {
    parentCardRows.push({ id: `parentCard-${cardId}`, type: 'parentCard', cardId })
  })
  Array.from(cardBonusMap.entries()).forEach(([cardId, cardType]) => {
    cardBonusRows.push({ id: `cardBonus-${cardId}`, type: 'cardBonus', cardId, cardType })
  })

  const rows: ScoringRow[] = [{ id: 'total', type: 'total' }]
  categoryRows.forEach((row) => {
    rows.push(row)
    if (row.type === 'category' && row.key === 'cards') {
      rows.push(...cardRows)
    }
    if (row.type === 'category' && row.key === 'parentCards') {
      rows.push(...parentCardRows)
    }
    if (row.type === 'category' && row.key === 'cardBonusVp') {
      rows.push(...cardBonusRows)
      rows.push(...markerRows.values())
    }
  })

  const gridTemplateColumns = `minmax(var(--scoring-label-min-width, 160px), 1.3fr) repeat(${scores.length}, minmax(var(--scoring-player-min-width, 120px), 1fr))`

  return (
    <div className="scoring-overlay">
      <div className="scoring-pad">
        <div className="scoring-header">
          <div className="scoring-title">{t(locale, 'ui.scoringPadTitle')}</div>
          <div className="scoring-tabs">
            <button
              type="button"
              onClick={() => setActiveTab('score')}
              className={activeTab === 'score' ? 'active' : ''}
            >
              {t(locale, 'ui.scoringTabScore')}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('stats')}
              className={activeTab === 'stats' ? 'active' : ''}
            >
              {t(locale, 'ui.scoringTabStats')}
            </button>
            {showDraftHistory ? (
              <button
                type="button"
                onClick={() => setActiveTab('draft')}
                className={activeTab === 'draft' ? 'active' : ''}
              >
                {t(locale, startingHandSelection?.kept ? 'solo.handHistory' : 'ui.scoringTabDraft')}
              </button>
            ) : null}
          </div>
          <button onClick={onClose}>{t(locale, 'ui.close')}</button>
        </div>
        {completionActions ? <div className="scoring-completion-actions">{completionActions}</div> : null}
        {activeTab === 'stats' ? (
          <StatsTab locale={locale} players={players} />
        ) : activeTab === 'draft' ? (
          startingHandSelection?.kept
            ? <StartingHandHistory locale={locale} selection={startingHandSelection.kept} />
            : <DraftTab locale={locale} players={players} />

        ) : teamScores?.length ? (
          <TeamScores locale={locale} scores={scores} teams={teamScores} players={players} configuration={teamConfiguration} />
        ) : (
        <div className="scoring-content">
          <div className="scoring-grid">
            <div className="scoring-row scoring-header-row" style={{ gridTemplateColumns }}>
              <div className="scoring-cell scoring-label">
                {t(locale, 'ui.scoringItem')}
              </div>
              {scores.map((player) => {
                const index = players.findIndex((statePlayer) => statePlayer.id === player.playerId)
                return (
                  <div key={`head-${player.playerId}`} className="scoring-cell scoring-player-name">
                    {getPlayerDisplayName(locale, player.playerName, index >= 0 ? index : undefined,
                      players[index]?.nameIsDefault)}
                  </div>
                )
              })}
            </div>
            {rows.map((row) => {
              const rowLabel: ReactNode =
                row.type === 'category'
                  ? t(locale, categoryLabelKey[row.key])
                  : row.type === 'card'
                    ? renderCardChildLabel(locale, row.cardId, row.cardType)
                    : row.type === 'parentCard'
                      ? <span className="scoring-card-label">{'· '}{row.cardId}</span>
                      : row.type === 'cardBonus'
                        ? renderCardChildLabel(locale, row.cardId, row.cardType, true)
                        : row.type === 'marker'
                          ? renderMarkerLabel(locale, row.marker)
                          : t(locale, 'ui.scoringTotal')
              return (
                <div key={row.id} data-score-row={row.id} className="scoring-row" style={{ gridTemplateColumns }}>
                  <div className="scoring-cell scoring-label">{rowLabel}</div>
                  {scores.map((player) => {
                    if (row.type === 'total') {
                      return (
                        <div key={`${row.id}-${player.playerId}`} className="scoring-cell">
                          <div className="scoring-cell-value">
                            {formatScore(player.total)}
                          </div>
                        </div>
                      )
                    }
                    if (row.type === 'category') {
                      const category = player.categories.find(
                        (item) => item.key === row.key,
                      )
                      const score = category ? formatScore(category.total) : '0'
                      const detail =
                        category && typeof category.quantity === 'number'
                          ? `${category.quantity}`
                          : ''
                      return (
                        <div key={`${row.id}-${player.playerId}`} className="scoring-cell">
                          <div className="scoring-cell-value">{score}</div>
                          {detail ? (
                            <div className="scoring-cell-detail">{detail}</div>
                          ) : null}
                        </div>
                      )
                    }
                    if (row.type === 'card') {
                      const category = player.categories.find(
                        (item) => item.key === 'cards',
                      )
                      const entry = category?.entries.find(
                        (item) =>
                          item.type === 'card' && item.cardId === row.cardId,
                      )
                      const score = entry ? formatScore(entry.score) : '0'
                      const pledgedBy = entry?.type === 'card' ? entry.pledgedBy : undefined
                      return (
                        <div key={`${row.id}-${player.playerId}`} className="scoring-cell">
                          <div className="scoring-cell-value">
                            {score}
                            {pledgedBy ? (
                              <span
                                className="scoring-pledge-badge"
                                data-testid="scoring-pledge-badge"
                                title={t(locale, 'ui.pledgedImprovement.tooltip', { card: getCardDisplayName(locale, pledgedBy) })}
                              >
                                {t(locale, 'ui.pledgedImprovement.badge')}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      )
                    }
                    if (row.type === 'parentCard') {
                      const category = player.categories.find(
                        (item) => item.key === 'parentCards',
                      )
                      const score = category?.entries.reduce(
                        (sum, item) =>
                          item.type === 'parentCard' && item.cardId === row.cardId && item.score !== 0
                            ? sum + item.score
                            : sum,
                        0,
                      )
                      const formattedScore = score ? formatScore(score) : '0'
                      return (
                        <div key={`${row.id}-${player.playerId}`} className="scoring-cell">
                          <div className="scoring-cell-value">{formattedScore}</div>
                        </div>
                      )
                    }
                    const category = player.categories.find(
                      (item) => item.key === 'cardBonusVp',
                    )
                    const score = category?.entries.reduce(
                      (sum, item) =>
                        ((row.type === 'marker' && item.type === 'marker' && item.cardId === row.marker.cardId && item.markerId === row.marker.markerId)
                          || (row.type === 'cardBonus' && item.type === 'bonus' && item.cardId === row.cardId))
                          ? sum + item.score
                          : sum,
                      0,
                    )
                    const formattedScore = score ? formatScore(score) : '0'
                    return (
                      <div key={`${row.id}-${player.playerId}`} className="scoring-cell">
                        <div className="scoring-cell-value">{formattedScore}</div>
                      </div>
                    )
                  })}
                </div>
              )
            })}
          </div>
        </div>
        )}
      </div>
    </div>
  )
}

function TeamScores({ locale, scores, teams, players, configuration }: {
  locale: Locale; scores: PlayerScoreSummary[]; teams: TeamScoreSummary[]; players: PlayerState[]; configuration?: TeamConfiguration
}) {
  const name = (playerId: string) => {
    const index = players.findIndex(player => player.id === playerId)
    const player = players[index]
    return getPlayerDisplayName(locale, player?.name ?? scores.find(score => score.playerId === playerId)?.playerName ?? playerId,
      index >= 0 ? index : undefined, player?.nameIsDefault)
  }
  return <div className="scoring-content team-scoring-content">
    {[...teams].sort((a, b) => a.rank - b.rank || a.teamIndex - b.teamIndex).map(team => {
      const members = team.playerIds.flatMap(id => scores.filter(score => score.playerId === id))
      return <section key={team.teamIndex} className="team-score" data-team-index={team.teamIndex}>
        <div className="team-score-heading">
          <span>{t(locale, 'team.rank', { rank: team.rank })}</span>
          <strong>{configuration?.mode === 'multihand' ? name(team.playerIds[0] ?? '') : t(locale, 'team.name', { number: team.teamIndex + 1 })}</strong>
          <span>{t(locale, 'team.score')} <b data-team-total>{formatScoreValue(team.total)}</b></span>
        </div>
        <p>{team.playerIds.map(name).join(' · ')}</p>
        <p>{t(locale, `team.scoring.${team.scoring}`)}</p>
        {team.factors.map(factor => <p key={factor.playerId} data-team-factor={factor.playerId}>{t(locale, 'team.productFactor', {
          name: name(factor.playerId), before: formatScoreValue(factor.total), after: formatScoreValue(factor.clampedTotal),
        })}</p>)}
        <details>
          <summary>{t(locale, 'team.members')}</summary>
          <div className="team-score-table-scroll"><table className="team-score-table">
            <thead><tr><th>{t(locale, 'ui.scoringItem')}</th>{members.map(score => <th key={score.playerId}>{name(score.playerId)}</th>)}
              {team.scoring === 'category-min' ? <th>{t(locale, 'team.score')}</th> : null}</tr></thead>
            <tbody><tr><th>{t(locale, 'ui.scoringTotal')}</th>{members.map(score => <td key={score.playerId}>{formatScoreValue(score.total)}</td>)}
              {team.scoring === 'category-min' ? <td>{formatScoreValue(team.total)}</td> : null}</tr>
              {categoryOrder.map(key => {
                const counted = team.categories.find(category => category.key === key)
                return <tr key={key}><th>{t(locale, categoryLabelKey[key])}</th>{members.map(score => {
                  const included = counted?.playerIds.includes(score.playerId) === true
                  return <td key={score.playerId} data-player-id={score.playerId} data-team-counted={included}
                    title={included ? t(locale, 'team.counted') : undefined}>{formatScoreValue(score.categories.find(category => category.key === key)?.total ?? 0)}</td>
                })}{team.scoring === 'category-min' ? <td>{formatScoreValue(counted?.total ?? 0)}</td> : null}</tr>
              })}
            </tbody>
          </table></div>
        </details>
      </section>
    })}
  </div>
}

type StatRow =
  | { kind: 'number'; labelKey: string; getValue: (s: PlayerStats) => number }
  | { kind: 'resources'; labelKey: string; getValue: (s: PlayerStats) => Partial<Resource> }

const STATS_ROWS: StatRow[] = [
  { kind: 'number', labelKey: 'ui.statsPlacedFarmers', getValue: (s) => s.placedFarmers },
  { kind: 'number', labelKey: 'ui.statsFirstPlayerCount', getValue: (s) => s.firstPlayerCount },
  { kind: 'number', labelKey: 'ui.statsTotalRoomsBuilt', getValue: (s) => s.totalRoomsBuilt },
  { kind: 'number', labelKey: 'ui.statsTotalMajorBuilt', getValue: (s) => s.totalMajorBuilt },
  { kind: 'number', labelKey: 'ui.statsTotalMinorBuilt', getValue: (s) => s.totalMinorBuilt },
  { kind: 'number', labelKey: 'ui.statsTotalOccupationBuilt', getValue: (s) => s.totalOccupationBuilt },
  { kind: 'number', labelKey: 'ui.statsHarvestedGrain', getValue: (s) => s.harvestedGrain },
  { kind: 'number', labelKey: 'ui.statsHarvestedVegetable', getValue: (s) => s.harvestedVegetable },
  { kind: 'resources', labelKey: 'ui.statsResourcesFromBoard', getValue: (s) => s.resourcesFromBoard },
  { kind: 'resources', labelKey: 'ui.statsResourcesFromCards', getValue: (s) => s.resourcesFromCards },
  { kind: 'resources', labelKey: 'ui.statsResourcesConverted', getValue: (s) => s.resourcesConverted },
  { kind: 'resources', labelKey: 'ui.statsFoodFromConversion', getValue: (s) => s.foodFromConversion },
]

const StatsTab = ({ locale, players }: { locale: Locale; players: PlayerState[] }) => {
  const gridTemplateColumns = `minmax(var(--scoring-label-min-width, 180px), 1.3fr) repeat(${players.length}, minmax(var(--scoring-player-min-width, 120px), 1fr))`
  return (
    <div className="scoring-content scoring-stats-tab">
      <div className="scoring-grid">
        <div className="scoring-row scoring-header-row" style={{ gridTemplateColumns }}>
          <div className="scoring-cell scoring-label">{t(locale, 'ui.scoringItem')}</div>
          {players.map((p, index) => (
            <div key={`stats-head-${p.id}`} className="scoring-cell scoring-player-name">{getPlayerDisplayName(locale, p.name, index, p.nameIsDefault)}</div>
          ))}
        </div>
        {STATS_ROWS.map((row) => (
          <div key={row.labelKey} className="scoring-row" style={{ gridTemplateColumns }}>
            <div className="scoring-cell scoring-label">{t(locale, row.labelKey)}</div>
            {players.map((p) => {
              const v = row.getValue(p.stats)
              if (row.kind === 'number') {
                return (
                  <div key={`${row.labelKey}-${p.id}`} className="scoring-cell">
                    <div className="scoring-cell-value">{v as number}</div>
                  </div>
                )
              }
              return (
                <div key={`${row.labelKey}-${p.id}`} className="scoring-cell">
                  <ResourceLine
                    locale={locale}
                    resources={v as Partial<Resource>}
                    className="scoring-cell-resources"
                  />
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}

const startingHandGroupLabels: Record<SoloHandGroupKind, string> = {
  occupation: 'solo.groups.occupation', minor: 'solo.groups.minor', 'moor-minor': 'solo.groups.moor-minor',
}

const StartingHandHistory = ({ locale, selection }: { locale: Locale; selection: NonNullable<SoloHandSelectionState['kept']> }) => (
  <div className="scoring-content">
    {selection.groups.map(group => <section key={group.kind}>
      <h3>{t(locale, startingHandGroupLabels[group.kind])}</h3>
      <ul>{group.cardIds.map(cardId => <li key={cardId}>{getCardDisplayName(locale, cardId)}</li>)}</ul>
    </section>)}
  </div>
)

const DraftTab = ({ locale, players }: { locale: Locale; players: PlayerState[] }) => (
  <div
    className="scoring-content scoring-draft-tab"
    style={{
      display: 'grid',
      gridTemplateColumns: `repeat(${players.length}, 1fr)`,
      gap: '16px',
    }}
  >
    {players.map((player, index) => (
      <div key={`draft-col-${player.id}`} className="scoring-draft-column">
        <div className="scoring-draft-header">
          {getPlayerDisplayName(locale, player.name, index, player.nameIsDefault)}
          <span className="scoring-draft-subheader">
            {' '}— {t(locale, 'ui.draftHistoryHeader')}
          </span>
        </div>
        {player.stats.draftHistory.length === 0 ? (
          <div className="scoring-draft-empty">{t(locale, 'ui.draftEmpty')}</div>
        ) : (
          <ul>
            {player.stats.draftHistory.map((entry) => {
              const name = getCardDisplayName(locale, entry.cardId)
              return (
                <li key={`${player.id}-pick-${entry.cardId}`}>
                  T{entry.draftTurn} ▸ {name}
                  {entry.playedTurn !== undefined ? (
                    <span className="scoring-draft-played">
                      {' '}({t(locale, 'ui.draftPlayedAt', { turn: entry.playedTurn })})
                    </span>
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}
        {player.stats.draftDiscarded.length > 0 ? (
          <div className="scoring-draft-discarded">
            <div className="scoring-draft-subheader">{t(locale, 'ui.draftDiscarded')}</div>
            <ul>
              {player.stats.draftDiscarded.map((cardId) => (
                <li key={`${player.id}-discard-${cardId}`}>
                  {getCardDisplayName(locale, cardId)}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    ))}
  </div>
)

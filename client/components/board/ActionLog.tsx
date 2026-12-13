import { memo, useMemo } from 'react'
import { boardContent, sameBoardInput } from './board-render-input'
import type { Locale } from '../../../shared/i18n'
import { t } from '../../../shared/i18n'
import type { GameState, PlayerState } from '../../../shared/contract/types'
import { prepareLogEntry } from './log-rendering'
import { LogParts } from './LogParts'
import { pickLogIcon, type LogIconKey } from './action-log-icons'
import { GuestIcon } from '../common/GuestIcon'
import type { ActionLogTimelineBucket, ActionLogTimelineRow } from '../../app/action-log-timeline'
import type {
  ReplayTimelineEntry,
  ReplayTimelineFilter,
  ReplayTimelineSummary,
} from '../../app/replay-timeline'

interface Props {
  locale: Locale
  log: GameState['log']
  rehearsalGroups?: { id: string; title: string; entries: GameState['log'] }[]
  playerNames?: Readonly<Record<string, string>>
  players?: readonly Pick<PlayerState, 'id' | 'color'>[]
  currentRound: number
  limit?: number
  timelineBuckets?: ActionLogTimelineBucket[]
  hideReplayControls?: boolean
  selectedReplayKey?: string | null
  replayFilter?: ReplayTimelineFilter
  replaySummary?: ReplayTimelineSummary
  onReplayFilterChange?: (filter: ReplayTimelineFilter) => void
  onSelectReplayEntry?: (entry: ReplayTimelineEntry) => void
  onReplayStep?: (direction: 'prev' | 'next') => void
  onReplayPlayPause?: () => void
  onReplayLatest?: () => void
  history?: { canLoadOlder: boolean; loadOlder: () => Promise<void>; loading: boolean; error: boolean; resetNotice: boolean }
  isReplayPlaying?: boolean
}

type RoundBucket = {
  round: number
  entries: GameState['log']
}

const groupByRound = (log: GameState['log'], currentRound: number): RoundBucket[] => {
  const buckets: RoundBucket[] = []
  let bucket: GameState['log'] = []
  let round = currentRound
  for (const entry of log) {
    if (entry.key === 'log.enterRound') {
      const r = Number(entry.params?.round ?? round)
      if (bucket.length > 0) {
        buckets.push({ round: Number.isFinite(r) ? r : round, entries: bucket })
        bucket = []
      }
      round = (Number.isFinite(r) ? r : round) - 1
      continue
    }
    bucket.push(entry)
  }
  if (bucket.length > 0) {
    buckets.push({ round, entries: bucket })
  }
  return buckets
}

const stateLogRows = (entries: GameState['log'], round: number, groupKey: string): ActionLogTimelineRow[] =>
  entries.map((logEntry, entryIndex) => ({
    kind: 'stateLog',
    key: `state-log-${groupKey}-${entryIndex}`,
    logEntry,
    label: '',
    round,
    replayable: false,
    strikethrough: false,
  }))

const filterRows = (
  buckets: ActionLogTimelineBucket[],
  filter: ReplayTimelineFilter,
): ActionLogTimelineBucket[] => {
  if (filter === 'all') return buckets

  return buckets
    .map((bucket) => ({
      ...bucket,
      rows: bucket.rows.filter((row) => row.kind === 'event' && row.status === filter),
    }))
    .filter((bucket) => bucket.rows.length > 0)
}

const rowClassName = (row: ActionLogTimelineRow, selected: boolean) => [
  'action-log__entry',
  row.kind === 'event' ? 'action-log__entry--event' : 'action-log__entry--state-log',
  row.kind === 'event' && row.status === 'canceled' ? 'action-log__entry--canceled' : '',
  row.kind === 'event' && row.status === 'missing' ? 'action-log__entry--missing' : '',
  selected ? 'is-current' : '',
].filter(Boolean).join(' ')

const LOG_ICON_CLASS: Partial<Record<LogIconKey, string>> = {
  harvest: 'grain',
  sheep: 'sheep',
  boar: 'boar',
  cattle: 'cattle',
  home: 'room-wood',
  family: 'child',
  resource: 'wood',
  card: 'minor',
}

function LogIcon({ icon }: { icon: LogIconKey }) {
  if (icon === 'guest') return <GuestIcon />
  const resourceClass = LOG_ICON_CLASS[icon]
  if (resourceClass) return <span className={`res-icon res-icon-${resourceClass}`} />
  return (
    <svg viewBox="0 0 24 24" focusable="false">
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1" />
    </svg>
  )
}

type LogRowProps = Pick<Props, 'locale' | 'onSelectReplayEntry'> & {
  content: ReturnType<typeof boardContent>
  row: ActionLogTimelineRow
  selected: boolean
  playerNames: Readonly<Record<string, string>>
  playerColors: Readonly<Record<string, PlayerState['color']>>
}

const LogRow = memo(function LogRow({
  row, selected, locale, playerNames, playerColors, onSelectReplayEntry,
}: LogRowProps) {
  const entry = row.logEntry
  const prepared = entry ? prepareLogEntry(entry, locale, playerNames, playerColors) : null
  const plainText = prepared?.plainText ?? row.label
  const playerName =
    entry?.playerId && playerNames[entry.playerId] !== undefined
      ? playerNames[entry.playerId]!
      : typeof entry?.params?.player === 'string' ? entry.params.player : ''
  return (
    <li
      data-testid={`action-log-row-${row.key}`}
      className={rowClassName(row, selected)}
      aria-disabled={!row.replayable}
      onClick={() => {
        if (row.kind === 'event' && row.replayable) onSelectReplayEntry?.(row.entry)
      }}
    >
      <span className="action-log__icon" aria-hidden>
        <LogIcon icon={pickLogIcon(plainText, entry?.key)} />
      </span>
      {playerName ? (
        <span className="action-log__player">{playerName.slice(0, 1)}</span>
      ) : null}
      <span
        className={[
          'action-log__text',
          row.strikethrough ? 'action-log__text--canceled' : '',
        ].filter(Boolean).join(' ')}
      >
        {prepared ? (
          <LogParts
            parts={prepared.parts}
            cardRefs={prepared.cardRefs}
            locale={locale}
          />
        ) : (
          plainText
        )}
      </span>
    </li>
  )
}, sameBoardInput)

export function ActionLog({
  locale,
  log,
  rehearsalGroups,
  playerNames = {},
  players,
  currentRound,
  limit = 80,
  timelineBuckets,
  hideReplayControls = false,
  selectedReplayKey,
  replayFilter = 'all',
  replaySummary,
  onReplayFilterChange,
  onSelectReplayEntry,
  onReplayStep,
  onReplayPlayPause,
  onReplayLatest,
  isReplayPlaying = false,
  history,
}: Props) {
  const isTimelineMode = !!timelineBuckets
  const content = boardContent(locale)
  const playerColors = useMemo(() => Object.fromEntries(players?.map(({ id, color }) => [id, color]) ?? []), [players])
  const sections = useMemo(() => {
    if (rehearsalGroups) return rehearsalGroups.map(group => ({
      key: group.id, title: group.title, rows: stateLogRows(group.entries, currentRound, group.id),
    }))
    const buckets = timelineBuckets ? filterRows(timelineBuckets, replayFilter)
      : groupByRound(log.slice(0, limit), currentRound).map((bucket, index) => ({
        round: bucket.round, rows: stateLogRows(bucket.entries, bucket.round, String(index)),
      }))
    return buckets.map((bucket, index) => ({
      key: isTimelineMode ? `round-${bucket.round}` : `round-${bucket.round}-${index}`,
      title: t(locale, 'ui.roundHeader', { round: bucket.round }), rows: bucket.rows,
    }))
  }, [rehearsalGroups, timelineBuckets, replayFilter, log, limit, currentRound, isTimelineMode, locale])
  const filters: ReplayTimelineFilter[] = ['all', 'active', 'canceled']

  return (
    <div className="action-log">
      <h3 className="action-log__title">{t(locale, rehearsalGroups ? 'ui.outcomeRehearsalLog' : 'ui.actionLog')}</h3>
      {isTimelineMode && !hideReplayControls && (
        <div className="action-log__controls">
          {filters.map((filter) => {
            const labelKey =
              filter === 'all'
                ? 'ui.actionLogFilterAll'
                : filter === 'active'
                  ? 'ui.actionLogFilterActive'
                  : 'ui.actionLogFilterCanceled'
            return (
              <button
                key={filter}
                type="button"
                className={[
                  'action-log__control',
                  replayFilter === filter ? 'is-active' : '',
                ].filter(Boolean).join(' ')}
                aria-label={t(locale, labelKey)}
                aria-pressed={replayFilter === filter}
                onClick={() => onReplayFilterChange?.(filter)}
              >
                {t(locale, labelKey)}
              </button>
            )
          })}
          <button
            type="button"
            className="action-log__control"
            aria-label={t(locale, 'ui.actionLogReplayPrev')}
            disabled={!onReplayStep}
            onClick={() => onReplayStep?.('prev')}
          >
            {t(locale, 'ui.actionLogReplayPrev')}
          </button>
          <button
            type="button"
            className="action-log__control"
            aria-label={t(
              locale,
              isReplayPlaying ? 'ui.actionLogReplayPause' : 'ui.actionLogReplayPlay',
            )}
            disabled={!onReplayPlayPause}
            onClick={onReplayPlayPause}
          >
            {t(locale, isReplayPlaying ? 'ui.actionLogReplayPause' : 'ui.actionLogReplayPlay')}
          </button>
          <button
            type="button"
            className="action-log__control"
            aria-label={t(locale, 'ui.actionLogReplayNext')}
            disabled={!onReplayStep}
            onClick={() => onReplayStep?.('next')}
          >
            {t(locale, 'ui.actionLogReplayNext')}
          </button>
          <button
            type="button"
            className="action-log__control"
            aria-label={t(locale, 'ui.actionLogReplayLatest')}
            disabled={!onReplayLatest}
            onClick={onReplayLatest}
          >
            {t(locale, 'ui.actionLogReplayLatest')}
          </button>
          {replaySummary && replaySummary.missingEvents > 0 ? (
            <span className="action-log__meta">{t(locale, 'ui.actionLogArchiveGap')}</span>
          ) : null}
        </div>
      )}
      <div className="action-log__body">
        {sections.length === 0 && (
          <p className="action-log__empty">{t(locale, 'ui.noLogEntries')}</p>
        )}
        {sections.map(section => (
          <div key={section.key} className="action-log__round-group">
            <div className="action-log__round-header">{section.title}</div>
            {section.rows.length === 0 && <p className="action-log__empty">{t(locale, 'ui.noLogEntries')}</p>}
            <ul className="action-log__list">
              {section.rows.map(row => (
                <LogRow
                  key={row.key}
                  row={row}
                  selected={selectedReplayKey === row.key}
                  locale={locale}
                  content={content}
                  playerNames={playerNames}
                  playerColors={playerColors}
                  onSelectReplayEntry={onSelectReplayEntry}
                />
              ))}
            </ul>
          </div>
        ))}
      </div>
      {history && (
        <div className="action-log__controls" data-testid="room-history-controls">
          {history.canLoadOlder && <button type="button" className="action-log__control" disabled={history.loading} onClick={() => { void history.loadOlder() }}>
            {t(locale, history.loading ? 'ui.historyLoading' : 'ui.historyLoadOlder')}
          </button>}
          <span role="status" className="action-log__meta">
            {history.error ? t(locale, 'ui.historyLoadError') : history.resetNotice ? t(locale, 'ui.historyUpdated') : ''}
          </span>
        </div>
      )}
    </div>
  )
}

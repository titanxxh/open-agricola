// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { ActionLogTimelineBucket } from '../../../app/action-log-timeline'
import type { GameEvent } from '../../../../shared/contract/events'
import { eventsToLogEntries } from '../../../../shared/events/log-mapper'
import { buildActionLogTimelineRows } from '../../../app/action-log-timeline'
import { ActionLog } from '../ActionLog'
import { clearCustomCardMetadata, registerCustomCardMetadata } from '../../../../shared/cards/custom-card-metadata'
import { registerLanguagePack, t } from '../../../../shared/i18n'

it('shows which card leaves play and which returns to the supply', () => {
  const log = [
    { key: 'log.playMinorImprovement', params: { player: 'A', improvements: 'M106_HorseButchery', returnedCards: ['Major_Moor_HorseSlaughterhouse2'] } },
    { key: 'log.playMinorImprovement', params: { player: 'B', improvements: 'M085_OvenInstallation', returnedCards: ['Major_Moor_HeatingOven'] } },
  ]
  const { container } = render(<ActionLog locale="zh" log={log} currentRound={4} />)
  expect(container.textContent).toContain('移除 M002 马屠宰场')
  expect(container.textContent).toContain('归还 供暖炉')
})

it('renders the same localized Guest rows and portraits from the snapshot or replay timeline', () => {
  const locale = 'guest-log-fixture'
  registerLanguagePack({ version: 1, locale, messages: {
    'log.guestGranted': '{player} receives a Guest from {card} for round {round}',
    'log.guestDispatched': '{player} dispatches a Guest to {space}',
    'log.guestVoided': "{player}'s Guest from {card} expires unused",
    'cardFaces.CI073_Guest.name': 'Guest',
    'actions.fishing.name': 'Fishing',
  } })
  const base = { schemaVersion: 1, round: 2, phase: 'work', visibility: 'public', actorPlayerId: 'p1' } as const
  const guest = { playerId: 'p1', guestId: 'guest:1', cardId: 'CI073_Guest' }
  const events: GameEvent[] = [
    { ...base, ...guest, id: 'grant', occurrenceId: 'grant', seq: 1, type: 'guest.granted', targetRound: 2 },
    { ...base, id: 'dispatch', occurrenceId: 'dispatch', seq: 2, type: 'actionSpace.useStarted', useId: 'use', spaceId: 'fishing',
      newPlacement: true, personUse: { workerId: 'guest:1', placementOrdinal: 3 }, accumulation: {}, workPhase: true },
    { ...base, ...guest, id: 'void', occurrenceId: 'void', seq: 3, type: 'guest.voided', guestId: 'guest:2' },
  ]
  const playerNames = { p1: 'Alice' }
  const actionNames = { fishing: 'actions.fishing.name' }
  const log = eventsToLogEntries(events, { playerNames, actionNames })
  const timelineBuckets = buildActionLogTimelineRows({
    entries: events.map((event, packetLocalIndex) => ({ key: event.id, kind: 'event', packetSeq: 1, packetLocalIndex,
      event, status: 'active', payloadSource: 'currentEvents', replayable: true })),
    stateLog: log, currentRound: 2, locale, playerNames, actionNames,
  })
  const { container, rerender } = render(<ActionLog locale={locale} log={log} playerNames={playerNames} currentRound={2} />)
  const checkRows = () => {
    expect(container.querySelectorAll('.action-log__icon img.res-icon-guest')).toHaveLength(3)
    expect(container).toHaveTextContent('Alice receives a Guest from Guest for round 2')
    expect(container).toHaveTextContent('Alice dispatches a Guest to Fishing')
    expect(container).toHaveTextContent("Alice's Guest from Guest expires unused")
  }
  checkRows()
  rerender(<ActionLog locale={locale} log={log} playerNames={playerNames} currentRound={2} timelineBuckets={timelineBuckets} />)
  checkRows()
})

it('names the space and both players of a cider entry', () => {
  const locale = 'cider-log-fixture'
  registerLanguagePack({ version: 1, locale, messages: {
    'log.drinkWithFriend': '{player} drinks with {friend} at {space}',
    'actions.fishing.name': 'Fishing',
  } })
  const event: GameEvent = {
    schemaVersion: 1, id: 'cider', occurrenceId: 'cider', seq: 1, round: 2, phase: 'work', visibility: 'public', actorPlayerId: 'p1',
    type: 'actionSpace.useStarted', useId: 'use', spaceId: 'fishing', newPlacement: true, ciderWith: 'p2', ciderDraws: 2,
    accumulation: { food: 1 }, workPhase: true,
  }
  const log = eventsToLogEntries([event], {
    playerNames: { p1: 'Player 1', p2: 'Player 2' }, actionNames: { fishing: 'actions.fishing.name' },
  })
  const { container } = render(<ActionLog locale={locale} log={log} playerNames={{ p1: 'Alice', p2: 'Bob' }} currentRound={2} />)
  expect(container).toHaveTextContent('Alice drinks with Bob at Fishing')
})

it.each(['zh', 'en'] as const)('renders summer grain provenance in its single result row in %s', locale => {
  const event: GameEvent = {
    schemaVersion: 1, id: 'summer-grain', occurrenceId: 'summer-grain', seq: 1,
    round: 1, phase: 'work', visibility: 'public', actorPlayerId: 'p1',
    type: 'resource.moved', sourceActionId: 'bonus-grain', resources: { grain: 1 },
    from: { kind: 'supply' }, to: { kind: 'player', playerId: 'p1' }, reason: 'gain',
    seasonalGrant: { season: 'summer' },
  }
  const log = eventsToLogEntries([event], { playerNames: { p1: 'Alice' } })
  const { container } = render(<ActionLog locale={locale} log={log} currentRound={4} />)
  expect(container.querySelectorAll('li')).toHaveLength(1)
  expect(container).toHaveTextContent(locale === 'zh' ? '夏季额外获得' : 'Summer extra gain')
  expect(container.querySelectorAll('[data-resource="grain"][data-amount="1"]')).toHaveLength(1)
  expect(container).not.toHaveTextContent('through-the-seasons')
})

it.each(['zh', 'en'] as const)('renders the actual free summer stables once in %s', locale => {
  const event: GameEvent = {
    schemaVersion: 1, id: 'summer-stables', occurrenceId: 'summer-stables', seq: 1,
    round: 1, phase: 'work', visibility: 'public', actorPlayerId: 'p1',
    type: 'farm.stableBuilt', sourceActionId: 'farm-expansion', newlyUsedTiles: [],
    stables: [{ playerId: 'p1', row: 0, col: 0 }, { playerId: 'p1', row: 0, col: 1 }],
    seasonalGrant: { season: 'summer' },
  }
  const log = eventsToLogEntries([event], { playerNames: { p1: 'Alice' } })
  const { container } = render(<ActionLog locale={locale} log={log} currentRound={4} />)
  expect(container.querySelectorAll('li')).toHaveLength(1)
  expect(container).toHaveTextContent(locale === 'zh' ? '夏季赠送 2 个畜栏' : 'Summer grants 2 free stable(s)')
  expect(container).not.toHaveTextContent(locale === 'zh' ? '支付' : 'Pays')
  expect(container).not.toHaveTextContent('through-the-seasons')
})

it.each([
  ['zh', 'sow', 'D175_Countryman', '播种'],
  ['en', 'sow', 'D175_Countryman', 'Sow'],
  ['zh', 'construct', 'D128_BuildingTycoon', '扩建房屋'],
  ['en', 'construct', 'D128_BuildingTycoon', 'Build Rooms'],
  ['zh', 'fence', 'A150_Stagehand', '围栏'],
  ['en', 'fence', 'A150_Stagehand', 'Fencing'],
] as const)('localizes granted %s action %s in the rendered log', (locale, actionId, cardId, actionName) => {
  const event: GameEvent = {
    schemaVersion: 1, id: 'granted', seq: 1, round: 1, phase: 'work', visibility: 'public',
    type: 'action.granted', actorPlayerId: 'p2', playerId: 'p2', actionId, cardId,
  }
  const log = eventsToLogEntries([event], { playerNames: { p2: 'Alice' } })
  const originalLog = structuredClone(log)
  const playerNames = { p2: 'Alice' }
  const timelineBuckets = buildActionLogTimelineRows({
    entries: [{ key: 'granted', kind: 'event', packetSeq: 1, packetLocalIndex: 0, event,
      status: 'active', payloadSource: 'currentEvents', replayable: true }],
    stateLog: log, currentRound: 1, locale, playerNames,
  })
  const { container, rerender } = render(<ActionLog locale={locale} log={log} currentRound={1}
    playerNames={playerNames} timelineBuckets={timelineBuckets} />)

  expect(container.querySelectorAll('li')).toHaveLength(1)
  expect(container).toHaveTextContent(locale === 'zh' ? `的 ${actionName} 行动` : `gains ${actionName} action`)
  expect(container).not.toHaveTextContent(new RegExp(`\\b${actionId}\\b`))
  expect(log[0]!.params!.action).toBe(`actions.${actionId === 'fence' ? 'fencing' : actionId}.name`)
  rerender(<ActionLog locale={locale === 'zh' ? 'en' : 'zh'} log={log} currentRound={1} />)
  expect(container).not.toHaveTextContent(new RegExp(`\\b${actionId}\\b`))
  expect(container).not.toHaveTextContent(/actions\.[\w-]+\.name|\{action\}/)
  expect(log).toEqual(originalLog)
})

it('localizes both ends of a pass by identity and deduplicates the snapshot against its event', () => {
  const event: GameEvent = {
    schemaVersion: 1, id: 'pass', seq: 1, round: 1, phase: 'work', visibility: 'public',
    type: 'card.passed', actorPlayerId: 'p1', fromPlayerId: 'p1', toPlayerId: 'p2', cardId: 'A001_Shelter',
  }
  const log = eventsToLogEntries([event], { playerNames: { p1: 'Player 2', p2: 'Player 2' } })
  const playerNames = { p1: 'Player 2', p2: '玩家 2' }
  const timelineBuckets = buildActionLogTimelineRows({
    entries: [{ key: 'pass', kind: 'event', packetSeq: 1, packetLocalIndex: 0, event,
      status: 'active', payloadSource: 'currentEvents', replayable: true }],
    stateLog: log, currentRound: 1, locale: 'zh', playerNames,
  })
  const { container } = render(<ActionLog locale="zh" log={log} currentRound={1}
    playerNames={playerNames} timelineBuckets={timelineBuckets} />)
  expect(container.querySelectorAll('li')).toHaveLength(1)
  expect(container).toHaveTextContent('Player 2')
  expect(container).toHaveTextContent('玩家 2')
  expect(log[0]!.params!.toPlayer).toBe('Player 2')
})

it.each(['en', 'zh'])('colors both seats passing a card even when all three names are identical in %s', locale => {
  const cardId = 'A001_Shelter'
  const name = t(locale, `cardFaces.${cardId}.name`)
  const playerNames = { p1: name, p2: name }
  const log = eventsToLogEntries([{
    schemaVersion: 1, id: 'pass', seq: 1, round: 1, phase: 'work', visibility: 'public',
    type: 'card.passed', fromPlayerId: 'p2', toPlayerId: 'p1', cardId,
  }], { playerNames })
  const { container } = render(<ActionLog locale={locale} log={log} currentRound={1} playerNames={playerNames}
    players={[{ id: 'p1', color: 'yellow' }, { id: 'p2', color: 'blue' }]} />)

  const row = container.querySelector('.action-log__text')!
  expect(row.textContent).toBe(t(locale, 'log.cardPassed', { fromPlayer: name, toPlayer: name, cardId: name }))
  expect(Array.from(row.querySelectorAll('[data-player-color]'), el => [el.textContent, el.getAttribute('data-player-color')]))
    .toEqual([[name, 'blue'], [name, 'yellow']])
  expect(row.childNodes[0]).toBe(row.querySelector('[data-player-color="blue"]'))
  expect(row.lastChild).toBe(row.querySelector('[data-player-color="yellow"]'))
})

it('keeps literal text, system rows and names without a known color readable', () => {
  const log = [
    { key: 'log.takeAction', playerId: 'p1', params: { player: 'Old name', action: '__rich_0__' } },
    { key: 'log.takeAction', playerId: 'unknown', params: { player: 'Archived name', action: 'Forest' } },
    { key: 'log.takeAction', params: { player: '{card:A001_Shelter}', action: 'Fishing' } },
    { key: 'log.startGame' },
  ]
  const { container } = render(<ActionLog locale="en" log={log} currentRound={1}
    playerNames={{ p1: '{player}' }} players={[{ id: 'p1', color: 'red' }]} />)
  expect(Array.from(container.querySelectorAll('.action-log__text'), row => row.textContent)).toEqual([
    '{player} takes __rich_0__', 'Archived name takes Forest', '{card:A001_Shelter} takes Fishing', t('en', 'log.startGame'),
  ])
  expect(container.querySelectorAll('[data-player-color]')).toHaveLength(1)
  expect(container.querySelector('[data-player-color="red"]')).toHaveTextContent('{player}')
})

it('resolves snapshot log names by player identity when account and generated names collide', () => {
  const log = [
    { key: 'log.takeAction', playerId: 'p1', params: { player: 'Player 6', action: '森林' } },
    { key: 'log.takeAction', playerId: 'p6', params: { player: 'Player 6', action: '捕鱼' } },
  ]
  const { container } = render(<ActionLog locale="zh" log={log} currentRound={1}
    playerNames={{ p1: 'Player 6', p6: '玩家 6' }} />)
  expect(container).toHaveTextContent('Player 6 选择 森林')
  expect(container).toHaveTextContent('玩家 6 选择 捕鱼')
  expect(log[1]!.params.player).toBe('Player 6')
})

it('retains the identity of an appended mother schedule even when names collide', () => {
  const log = eventsToLogEntries([{
    schemaVersion: 1, id: 'mother6', seq: 1, round: 1, phase: 'work', visibility: 'public',
    actorPlayerId: 'p6', type: 'parent.motherScheduled', playerId: 'p6', cardId: 'PR12',
    targetRound: 1, reward: 'clay',
  }], { playerNames: { p1: 'Player 6', p6: 'Player 6' } })
  const { container } = render(<ActionLog locale="zh" log={log} currentRound={1}
    playerNames={{ p1: 'Player 6', p6: '玩家 6' }} />)
  expect(container).toHaveTextContent('玩家 6 的 PR12')
  expect(container).not.toHaveTextContent('Player 6')
})

it('retains the receiving player identity in action detail logs when names collide', () => {
  const log = eventsToLogEntries([{
    schemaVersion: 1, id: 'receive6', seq: 1, round: 1, phase: 'preparation', visibility: 'public',
    actorPlayerId: 'p6', type: 'resource.moved', sourceActionId: 'receive', sourceCardId: 'PR11',
    resources: { food: 1 }, from: { kind: 'roundCard', round: 1 },
    to: { kind: 'player', playerId: 'p6' }, reason: 'receive',
  }], { playerNames: { p1: 'Player 6', p6: 'Player 6' } })
  const { container } = render(<ActionLog locale="zh" log={log} currentRound={1}
    playerNames={{ p1: 'Player 6', p6: '玩家 6' }} />)
  expect(container).toHaveTextContent('玩家 6 选择 接收')
  expect(container).not.toHaveTextContent('Player 6')
})

it('preserves an older timeline DOM row when a new round is prepended', () => {
  const old: ActionLogTimelineBucket = { round: 1, rows: [{
    kind: 'stateLog', key: 'older', logEntry: { key: 'log.startGame' }, label: '', round: 1, replayable: false, strikethrough: false,
  }] }
  const { rerender } = render(<ActionLog locale="en" log={[]} currentRound={1} timelineBuckets={[old]} />)
  const original = screen.getByTestId('action-log-row-older')
  rerender(<ActionLog locale="en" log={[]} currentRound={2} timelineBuckets={[{ round: 2, rows: [] }, old]} />)
  expect(screen.getByTestId('action-log-row-older')).toBe(original)
})

const replayEvent = (id: string, seq: number): GameEvent => ({
  schemaVersion: 1,
  id,
  seq,
  round: 2,
  phase: 'work',
  visibility: 'public',
  actorPlayerId: 'p1',
  type: 'resource.moved',
  resources: { wood: 3 },
  from: { kind: 'actionSpace', spaceId: 'forest' },
  to: { kind: 'player', playerId: 'p1' },
  reason: 'collect',
})

const buckets: ActionLogTimelineBucket[] = [
  {
    round: 2,
    rows: [
      {
        kind: 'event',
        key: 'event-active',
        entry: {
          key: 'event-active',
          kind: 'event',
          packetSeq: 1,
          packetLocalIndex: 0,
          event: replayEvent('event-active', 1),
          status: 'active',
          payloadSource: 'currentEvents',
          replayable: true,
        },
        logEntry: { key: 'log.placeFarmer', params: { player: '玩家A', action: '森林' } },
        label: '',
        round: 2,
        status: 'active',
        replayable: true,
        strikethrough: false,
      },
      {
        kind: 'event',
        key: 'event-canceled',
        entry: {
          key: 'event-canceled',
          kind: 'event',
          packetSeq: 2,
          packetLocalIndex: 0,
          event: replayEvent('event-canceled', 2),
          status: 'canceled',
          payloadSource: 'canceledArchive',
          replayable: true,
        },
        logEntry: {
          key: 'log.actionExclusiveUseCleared',
          params: { player: '玩家B', action: '建栅栏' },
        },
        label: '',
        round: 2,
        status: 'canceled',
        replayable: true,
        strikethrough: true,
      },
      {
        kind: 'stateLog',
        key: 'state-log-1',
        logEntry: { key: 'log.startGame' },
        label: '',
        round: 2,
        replayable: false,
        strikethrough: false,
      },
    ],
  },
]

describe('ActionLog', () => {
  it('refreshes selection, callbacks and replacement events under the same replay key', () => {
    const first = vi.fn()
    const second = vi.fn()
    const props = { locale: 'zh', currentRound: 2, log: [], timelineBuckets: buckets }
    const { rerender } = render(<ActionLog {...props} onSelectReplayEntry={first} />)
    const row = screen.getByTestId('action-log-row-event-active')
    rerender(<ActionLog {...props} timelineBuckets={structuredClone(buckets)} onSelectReplayEntry={second} />)
    fireEvent.click(row)
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledOnce()
    rerender(<ActionLog {...props} onSelectReplayEntry={second} selectedReplayKey="event-active" />)
    expect(row).toHaveClass('is-current')
    const replaced = structuredClone(buckets)
    const replacement = replaced[0]!.rows[0]!
    if (replacement.kind !== 'event') throw new Error('Expected replay event')
    replacement.entry.event = { ...replayEvent('event-active', 1), occurrenceId: 'another-attempt' }
    rerender(<ActionLog {...props} timelineBuckets={replaced} onSelectReplayEntry={second} selectedReplayKey="event-active" />)
    fireEvent.click(row)
    expect(second).toHaveBeenLastCalledWith(replacement.entry)
    const filtered = structuredClone(replaced)
    filtered[0]!.rows[0] = { ...replacement, replayable: false, logEntry: null, label: 'Hidden', status: 'missing' }
    rerender(<ActionLog {...props} timelineBuckets={filtered} onSelectReplayEntry={second} />)
    expect(row).not.toHaveClass('is-current')
    expect(row).toHaveAttribute('aria-disabled', 'true')
    expect(row).toHaveTextContent('Hidden')
    expect(row).not.toHaveTextContent('玩家A')
    fireEvent.click(row)
    expect(second).toHaveBeenCalledTimes(2)
  })

  it('refreshes names, colors and metadata for matching log rows', () => {
    const id = 'CUSTOM_RefreshDisplay'
    const register = (name: string) => registerCustomCardMetadata({
      cardType: 'minor',
      cardJson: { id, name, deck: 'CUSTOM', number: 0, desc: ['Supply'], implemented: true },
    })
    const log = [{ key: 'log.cardEffectGain', playerId: 'p1', params: { player: 'Player 1', cardId: id, gain: { wood: 1 } } }]
    const panel = (name: string, color: 'red' | 'yellow') =>
      <ActionLog locale="en" currentRound={1} log={log} playerNames={{ p1: name }} players={[{ id: 'p1', color }]} />
    try {
      register('Alpha')
      const { container, rerender } = render(panel('Alice', 'red'))
      const player = () => container.querySelector('.action-log__player-name')
      expect(container).toHaveTextContent('Alpha')
      expect(player()).toHaveTextContent('Alice')
      rerender(panel('Bob', 'red'))
      expect(player()).toHaveTextContent('Bob')
      rerender(panel('Bob', 'yellow'))
      expect(player()).toHaveAttribute('data-player-color', 'yellow')
      register('Beta')
      rerender(panel('Bob', 'yellow'))
      expect(container).toHaveTextContent('Beta')
      expect(container).not.toHaveTextContent('Alpha')
    } finally {
      clearCustomCardMetadata()
    }
  })

  it('refreshes identical entries when the language pack is replaced in place', () => {
    const locale = 'en-x-log-refresh'
    const log = [{ key: 'log.startGame' }]
    registerLanguagePack({ version: 1, locale, messages: { 'log.startGame': 'Original' } })
    const { container, rerender } = render(<ActionLog locale={locale} currentRound={1} log={log} />)
    expect(container).toHaveTextContent('Original')
    registerLanguagePack({ version: 1, locale, messages: { 'log.startGame': 'Updated' } })
    rerender(<ActionLog locale={locale} currentRound={1} log={log} />)
    expect(container).toHaveTextContent('Updated')
  })

  it('keeps rule-critical log icons visible without emoji glyphs', () => {
    const { container } = render(
      <ActionLog
        locale="en"
        currentRound={1}
        log={[
          { key: 'log.harvest', params: { round: 1 } },
          { key: 'log.startGame' },
        ]}
      />,
    )

    expect(container.textContent).not.toMatch(/\p{Extended_Pictographic}/u)
    expect(container.querySelectorAll('.action-log__icon .res-icon, .action-log__icon svg'))
      .toHaveLength(2)
  })

  it('renders translated entries with icons', () => {
    render(
      <ActionLog
        locale="zh"
        currentRound={1}
        log={[
          { key: 'log.placeFarmer', params: { player: '玩家A', action: '森林' } },
          { key: 'log.startGame' },
        ]}
      />,
    )
    expect(screen.getAllByRole('listitem').length).toBeGreaterThan(0)
  })

  it('localizes stable harvest exchange source ids', () => {
    const { container } = render(
      <ActionLog
        locale="zh"
        currentRound={1}
        log={[{
          key: 'log.harvestFeedConvert',
          params: {
            player: '玩家A',
            source: '__basic__',
            cost: { grain: 1 },
            food: { food: 1 },
          },
        }]}
      />,
    )

    expect(container.textContent).toContain('基础转化')
    expect(container.textContent).not.toContain('__basic__')
  })

  it('explains provisional rollback outcomes', () => {
    render(
      <ActionLog
        locale="zh"
        currentRound={1}
        log={[
          { key: 'log.provisionalProtectedObservationRejected' },
          { key: 'log.provisionalContinuationCommandRejected' },
          { key: 'log.provisionalContinuationRollback' },
        ]}
      />,
    )

    expect(screen.getByText(
      '随机或隐藏信息效果未执行：当前行动的必做后续尚未确定可以完成，因此结果不能公开。系统已恢复到操作前；游戏状态变化前不能重试该操作。',
    )).toBeInTheDocument()
    expect(screen.getByText(
      '该选择未执行：执行后会导致当前行动的必做后续无法完成。系统已恢复到选择前；游戏状态变化前不能重试该选项。',
    )).toBeInTheDocument()
    expect(screen.getByText(
      '必做后续无法完成：系统已撤销暂定效果并恢复到之前的选择；游戏状态变化前不能重复该选择。',
    )).toBeInTheDocument()
  })

  it('groups entries by round using log.enterRound markers', () => {
    const { container } = render(
      <ActionLog
        locale="zh"
        currentRound={2}
        log={[
          { key: 'log.placeFarmer', params: { player: 'X', action: '森林' } },
          { key: 'log.enterRound', params: { round: 2 } },
          { key: 'log.placeFarmer', params: { player: 'Y', action: '农场扩建' } },
          { key: 'log.enterRound', params: { round: 1 } },
          { key: 'log.startGame' },
        ]}
      />,
    )
    expect(container.querySelectorAll('.action-log__round-header')).toHaveLength(3)
  })

  it('renders empty state when log is empty', () => {
    render(<ActionLog locale="zh" currentRound={1} log={[]} />)
    expect(screen.getByText('暂无')).toBeInTheDocument()
  })

  it('renders one integrated replay panel without tabs', () => {
    render(<ActionLog locale="zh" currentRound={2} log={[]} timelineBuckets={buckets} />)

    expect(screen.getByText('行动记录')).toBeInTheDocument()
    expect(screen.queryByRole('tab')).toBeNull()
    expect(screen.getByText('全部')).toBeInTheDocument()
    expect(screen.queryByText('log.placeFarmer')).toBeNull()
    expect(screen.queryByText('log.actionExclusiveUseCleared')).toBeNull()
    expect(screen.getByText(/玩家A 放置工人/)).toBeInTheDocument()
    expect(screen.getByText(/游戏开始/)).toBeInTheDocument()
  })

  it('uses strikethrough for canceled rows and keeps state log rows non-replayable', () => {
    render(<ActionLog locale="zh" currentRound={2} log={[]} timelineBuckets={buckets} />)

    expect(screen.getByTestId('action-log-row-event-canceled')).toHaveClass(
      'action-log__entry--canceled',
    )
    expect(screen.getByTestId('action-log-row-state-log-1')).toHaveAttribute(
      'aria-disabled',
      'true',
    )
  })

  it('calls onSelectReplayEntry only for replayable event rows', () => {
    const onSelectReplayEntry = vi.fn()
    render(
      <ActionLog
        locale="zh"
        currentRound={2}
        log={[]}
        timelineBuckets={buckets}
        onSelectReplayEntry={onSelectReplayEntry}
      />,
    )

    fireEvent.click(screen.getByTestId('action-log-row-event-active'))
    fireEvent.click(screen.getByTestId('action-log-row-state-log-1'))

    expect(onSelectReplayEntry).toHaveBeenCalledTimes(1)
    expect(onSelectReplayEntry.mock.calls[0]?.[0].key).toBe('event-active')
  })

  it('renders accumulation log resources without leaking raw placeholders', () => {
    const { container } = render(
      <ActionLog
        locale="en"
        currentRound={2}
        log={[
          {
            key: 'log.actionAccumulated',
            params: { action: 'actions.forest.name', resources: { wood: 3 } },
          },
          {
            key: 'log.resourceAccumulated',
            params: { target: 'actionSpace', action: 'actions.fishing.name', resources: { food: 1 } },
          },
          {
            key: 'log.resourceAccumulated',
            playerId: 'p1',
            params: {
              target: 'card',
              player: 'Alice',
              cardId: 'Major_ClayOven',
              resources: { food: 2 },
            },
          },
          {
            key: 'log.resourceAccumulated',
            params: { target: 'roundCard', round: 7, resources: { stone: 1 } },
          },
          {
            key: 'log.resourceAccumulated',
            params: { target: 'roundCard', round: Number.NaN, resources: { clay: 1 } },
          },
        ]}
        players={[{ id: 'p1', color: 'purple' }]}
      />,
    )

    const text = container.textContent ?? ''
    expect(text).toContain('Forest')
    expect(text).toContain('Fishing')
    expect(text).toContain('Clay Oven')
    expect(container.querySelector('[data-player-color="purple"]')).toHaveTextContent('Alice')
    expect(text).toContain('Round 7')
    expect(text).toContain('round card')
    expect(text).not.toContain('log.actionAccumulated')
    expect(text).not.toContain('log.resourceAccumulated')
    expect(text).not.toContain('[object Object]')
    expect(text).not.toContain('{resources}')
    expect(text).not.toContain('Round NaN')
    expect(text).not.toContain('第 NaN')

    expect(container.querySelector('[data-resource="wood"][data-amount="3"]')).not.toBeNull()
    expect(container.querySelector('[data-resource="food"][data-amount="1"]')).not.toBeNull()
    expect(container.querySelector('[data-resource="food"][data-amount="2"]')).not.toBeNull()
    expect(container.querySelector('[data-resource="stone"][data-amount="1"]')).not.toBeNull()
    expect(container.querySelector('[data-resource="clay"][data-amount="1"]')).not.toBeNull()
  })

  it('colors only the named player part of an older card text in the timeline', () => {
    const playerNames = { p2: '小红' }
    const log = [{ key: 'log.cardInfoboxChanged', params: { cardId: 'D159_ReedSeller', text: '',
      textParts: [{ playerId: 'p2' }, { text: ': 小红 2 <FOOD>' }] } }]
    const { container } = render(
      <ActionLog
        locale="en"
        currentRound={2}
        playerNames={playerNames}
        players={[{ id: 'p2', color: 'green' }]}
        log={log}
        timelineBuckets={buildActionLogTimelineRows({ entries: [], stateLog: log, currentRound: 2, locale: 'en', playerNames })}
      />,
    )
    expect(container.textContent).toContain('小红: 小红 2 <FOOD>')
    expect(container.querySelectorAll('[data-player-color]')).toHaveLength(1)
    expect(container.querySelector('[data-player-color="green"]')).toHaveTextContent('小红')
  })

  it('renders rich card and resource log params without leaking raw objects or html', () => {
    const { container } = render(
      <ActionLog
        locale="en"
        currentRound={2}
        log={[
          {
            key: 'log.cardInfoboxChanged',
            params: { cardId: 'B021_HayloftBarn', text: '<b>Food: 3</b>' },
          },
          {
            key: 'log.cardStackChanged',
            params: { cardId: 'C081_MaterialHub', resources: { wood: 2 } },
          },
          {
            key: 'log.cardResourcePairsStored',
            params: {
              player: 'Alice',
              cardId: 'C146_WorkshopAssistant',
              pairs: [{ wood: 1, clay: 1 }, { reed: 1, stone: 1 }],
            },
          },
          {
            key: 'log.futureMeepleResolved',
            params: {
              player: 'Alice',
              cardId: 'B157_Salter',
              round: 3,
              roomType: '',
              resources: { food: 2 },
            },
          },
          {
            key: 'log.farmCropAdded',
            params: { player: 'Alice', crops: { grain: 1 } },
          },
          {
            key: 'log.cardSwappedWithBoard',
            params: {
              player: 'Alice',
              fromCardId: 'B021_HayloftBarn',
              toCardId: 'C081_MaterialHub',
            },
          },
        ]}
      />,
    )

    const text = container.textContent ?? ''
    expect(text).toContain('Food: 3')
    expect(text).toContain('Hayloft Barn')
    expect(text).toContain('Material Hub')
    expect(text).toContain('Workshop Assistant')
    expect(text).toContain('Salter')
    expect(text).not.toContain('[object Object]')
    expect(text).not.toContain('log.cardInfoboxChanged')
    expect(container.querySelector('b')).toBeNull()
    expect(container.querySelector('[data-resource="clay"][data-amount="1"]')).not.toBeNull()
    expect(container.querySelector('[data-resource="reed"][data-amount="1"]')).not.toBeNull()
    expect(container.querySelector('[data-resource="stone"][data-amount="1"]')).not.toBeNull()
    expect(container.querySelector('[data-resource="wood"][data-amount="2"]')).not.toBeNull()
    expect(container.querySelector('[data-resource="food"][data-amount="2"]')).not.toBeNull()
    expect(container.querySelector('[data-resource="grain"][data-amount="1"]')).not.toBeNull()
    expect(container.querySelectorAll('.log-card-link').length).toBeGreaterThanOrEqual(3)
  })

  it('localizes structured card trigger details at render time', () => {
    const { container } = render(
      <ActionLog
        locale="zh"
        currentRound={2}
        log={[
          {
            key: 'log.cardTriggered',
            params: {
              cardId: 'B048_ForestStone',
              triggerAction: 'actions.forest.name',
              replacement: true,
              optional: true,
              declined: true,
            },
          },
        ]}
      />,
    )

    const text = container.textContent ?? ''
    expect(text).toContain('森林')
    expect(text).toContain('替换')
    expect(text).toContain('可选')
    expect(text).toContain('已拒绝')
    expect(text).not.toContain('actions.forest.name')
    expect(text).not.toContain('replacement')
  })

  it.each(['zh', 'en'] as const)('names unnamed card actions by their card in %s, including retained rows', locale => {
    const cosmographer = locale === 'zh' ? '宇宙学家' : 'Cosmographer'
    const trappist = locale === 'zh' ? '修道院啤酒' : 'Trappist Beer'
    const { container } = render(<ActionLog locale={locale} currentRound={4} log={[
      { key: 'log.cardTriggered', params: { cardId: 'CFL039_Cosmographer', triggerAction: 'card_CFL039_Cosmographer_place' } },
      { key: 'log.cardTriggered', params: { cardId: 'CFL061_BlacklegChicken', triggerAction: 'card_CFL027_TrappistBeer_skip' } },
      { key: 'log.actionDetail', params: { player: 'Alice', action: 'card_CFL027_TrappistBeer_skip', detailParts: { costs: { grain: 1 } } } },
    ]} />)
    const rows = [...container.querySelectorAll('li')].map(row => row.textContent ?? '')
    expect(rows.join('\n')).not.toMatch(/card_CFL0/)
    expect(rows.find(row => row.includes(cosmographer))).not.toMatch(/[(（]/)
    expect(rows.some(row => row.includes(t(locale, 'log.cardEffectAction', { card: trappist })))).toBe(true)
    expect(rows.filter(row => row.includes(t(locale, 'log.cardEffectAction', { card: trappist })))).toHaveLength(2)
  })

  it('renders seasonal payments and internal trigger actions in Chinese', () => {
    const triggers = ['pay', 'breed', 'improvement', 'take-from-card', 'occupation'].map((triggerActionId, index) => ({
      schemaVersion: 1 as const, id: `trigger-${index}`, seq: index + 1, round: 1,
      phase: 'work' as const, visibility: 'public' as const, type: 'card.triggered' as const,
      cardId: 'through-the-seasons:spring', actorPlayerId: 'p1', triggerActionId,
    }))
    const { container } = render(<ActionLog locale="zh" currentRound={1} log={[
      ...eventsToLogEntries(triggers, { playerNames: { p1: '玩家 1' } }),
      { key: 'log.cardEffectPay', params: { player: '玩家 1', cardId: 'through-the-seasons:winter', cost: { wood: 1 } } },
    ]} />)
    expect(container.textContent).toContain('春季')
    expect(container.textContent).toContain('冬季')
    expect(container.textContent).toContain('支付资源')
    expect(container.textContent).toContain('繁殖')
    expect(container.textContent).toContain('改良')
    expect(container.textContent).toContain('从卡牌取资源')
    expect(container.textContent).toContain('打出职业')
    expect(container.textContent).not.toContain('课程')
    expect(container.textContent).not.toMatch(/through-the-seasons:|\(pay\)|\(breed\)|\(improvement\)/)
  })

  it('localizes future worker room types and worker return destinations', () => {
    const { container } = render(
      <ActionLog
        locale="zh"
        currentRound={2}
        log={[
          {
            key: 'log.futureMeepleResolved',
            params: {
              player: '玩家A',
              cardId: 'B157_Salter',
              round: 6,
              roomType: 'clay',
              resources: { food: 2 },
            },
          },
          {
            key: 'log.workerReturned',
            params: { destination: 'home' },
          },
        ]}
      />,
    )

    const text = container.textContent ?? ''
    expect(text).toContain('黏土')
    expect(text).toContain('回收工人回家')
    expect(text).not.toContain('clay')
    expect(text).not.toContain('home')
  })
})

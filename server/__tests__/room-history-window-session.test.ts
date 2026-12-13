import { describe, expect, it } from 'vitest'
import { PostgresRoomPersistence } from '../game/persistence/postgres-adapter'
import { createTestDatabase } from './_helpers/postgres'
import { InMemoryRoomPersistence } from '../game/persistence/memory-adapter'
import { eventsToLogEntries } from '../../shared/events/log-mapper'
import type { GameEvent } from '../../shared/contract/events'
import { withRoomParticipantNames } from '../connection/history-presentation'
import { buildRoomHistoryPage as buildServerHistoryPage, createSyncPayloadBatch, GameSession } from '../game/authoritative-session'
import { createWorkSession } from './_helpers/session-fixtures'
import { buildReplayActionLogPresentation } from '../../client/app/replay-action-log-presentation'
import { rehydrateState, serializeSessionSnapshot, serializeState } from '../../shared/session/serialization'
import { buildRoomHistoryPage, describeHistory, HISTORY_WINDOW_GROUPS, HistoryBranchChangedError } from '../../shared/session/history-window'
import { frameHash, type JsonValue } from '../game/replay-codec'

const setup = () => createWorkSession({
  seed: 563,
  configure: state => { state.players.forEach(player => { player.resources.food = 100 }) },
})
const addActions = (session: GameSession, count: number) => {
  for (let index = 0; index < count; index++) {
    let response = session.getState()
    while (response.interaction.stateId === 'wait') {
      const request = response.interaction.request
      if (request.kind !== 'confirm-next-player' && request.kind !== 'confirm-player-switch') throw new Error(`Unexpected ${request.kind}`)
      response = session.resolveChoice(request.kind === 'confirm-next-player' ? request.nextPlayerIndex : request.fromPlayerIndex, 'confirm')
    }
    const actor = response.state.currentPlayerIndex
    const available = session.getActionAvailability(actor)
    const space = ['forest', 'reed-bank', 'fishing', 'day-laborer'].find(id => available[id])
    if (!space) throw new Error('No collection action available')
    expect(session.takeAction(actor, space).ok).toBe(true)
  }
}

describe('complete operation-group Room history pages', () => {
  it('binds cursors to the visible seat set independently of its order or duplicate entries', () => {
    const session = setup()
    try {
      addActions(session, 28)
      const canonical = session.withCtx(() => serializeState(session.state, {}))
      const page = buildServerHistoryPage(canonical, ['p1', 'p2'])
      expect(page.window.nextCursor).not.toBeNull()
      const project = createSyncPayloadBatch(session)
      const response = session.getState()
      for (const seats of [['p1', 'p2'], ['p1'], ['p2'], []]) {
        const window = project(response, seats).historyWindow!
        const portable = buildRoomHistoryPage(canonical, seats)
        expect(window).toEqual(portable.window)
        expect(session.buildSyncPayload(response, seats, 'viewer', undefined, true).historyWindow).toEqual(portable.window)
        expect(buildServerHistoryPage(canonical, seats, portable.window.nextCursor!))
          .toEqual(buildRoomHistoryPage(canonical, seats, window.nextCursor!))
        expect(window.nextCursor).not.toBeNull()
      }
      const older = buildRoomHistoryPage(canonical, ['p1', 'p2'], page.window.nextCursor!)
      expect(buildRoomHistoryPage(canonical, ['p2', 'p1', 'p2'], page.window.nextCursor!)).toEqual(older)
      expect(() => buildRoomHistoryPage(canonical, ['p1'], page.window.nextCursor!)).toThrow(HistoryBranchChangedError)
      expect(() => buildRoomHistoryPage(canonical, [], page.window.nextCursor!)).toThrow(HistoryBranchChangedError)
    } finally { session.dispose() }
  })

  it('does not expose hidden hand payload changes through projection anchors', () => {
    const session = createWorkSession({ seed: 10, configure: state => {
      state.players[1]!.minorHand = ['D036_BreedRegistry']
    } })
    try {
      expect(session.takeAction(0, 'forest').ok).toBe(true)
      expect(session.resolveChoice(1, 'confirm').ok).toBe(true)
      expect(session.takeAction(1, 'sheep-market').ok).toBe(true)
      expect(session.resolveChoice(1, 'confirm', { zones: [] }).ok).toBe(true)
      const raw = session.withCtx(() => serializeState(session.state, {}))
      const hidden = raw.events.find(event => event.type === 'card.stateChanged' && event.cardId === 'D036_BreedRegistry')!
      const before = buildRoomHistoryPage(raw, ['p1'])
      const extra = { ...hidden, id: 'additional-hidden-event', occurrenceId: 'hidden-occurrence', seq: raw.nextEventSeq }
      const changed = { ...raw, events: [...raw.events, extra], nextEventSeq: raw.nextEventSeq + 1 }
      const after = buildServerHistoryPage(changed, ['p1'])
      expect(after).toEqual(buildRoomHistoryPage(changed, ['p1']))
      expect(buildServerHistoryPage(changed, ['p2'])).toEqual(buildRoomHistoryPage(changed, ['p2']))
      expect(after.window.projectionHeads).toEqual(before.window.projectionHeads)
      expect(after.window.logRecords).toEqual(before.window.logRecords)
      expect(after.window.eventRecords).toEqual(before.window.eventRecords)
      expect(after.window.archiveRecords).toEqual(before.window.archiveRecords)
      expect(JSON.stringify(after)).not.toContain('additional-hidden-event')
      expect(JSON.stringify(after)).not.toContain('D036_BreedRegistry')
    } finally { session.dispose() }
  })
  it('accepts older cursors across normal appends but rejects same-length replacements outside the window', () => {
    const session = setup()
    try {
      addActions(session, 28)
      const before = session.withCtx(() => serializeState(session.state, {}))
      const page = buildRoomHistoryPage(before, ['p1'])
      const older = buildRoomHistoryPage(before, ['p1'], page.window.nextCursor!)
      addActions(session, 2)
      const appended = session.withCtx(() => serializeState(session.state, {}))
      expect(buildRoomHistoryPage(appended, ['p1']).window.branchId).toBe(page.window.branchId)
      expect(buildRoomHistoryPage(appended, ['p1'], page.window.nextCursor!).log).toEqual(older.log)
      const changed = [...session.state.log]
      changed[changed.length - 1] = { key: 'log.startGame', params: { replaced: true } }
      session.loadState({ ...session.state, log: changed })
      expect(() => buildRoomHistoryPage(session.withCtx(() => serializeState(session.state, {})), ['p1'], page.window.nextCursor!)).toThrow(HistoryBranchChangedError)
    } finally { session.dispose() }
  })

  it('pages every log, event and cancellation exactly once without changing the raw Frame or cursor', () => {
    const session = setup()
    addActions(session, 28)
    const canonical = session.withCtx(() => serializeState(session.state, {}))
    const beforeHash = frameHash(canonical as unknown as JsonValue)
    const beforeCursor = session.createSessionPrivateCursor()
    const full = session.buildSyncPayload(session.getState(), ['p1']).state
    const dev = session.buildSyncPayload(session.getState(), ['p1'], 'dev-viewer', undefined, true)
    expect(dev.historyWindow!.operationGroupIds).toHaveLength(HISTORY_WINDOW_GROUPS)
    expect(dev.state.roundActionOrder).toEqual(session.state.roundActionOrder)
    expect(dev.state).not.toHaveProperty('gameSeed')
    const pages = [buildRoomHistoryPage(canonical, ['p1'])]
    expect(pages[0]!.window.operationGroupIds).toHaveLength(HISTORY_WINDOW_GROUPS)
    while (pages.at(-1)!.window.nextCursor) pages.push(buildRoomHistoryPage(canonical, ['p1'], pages.at(-1)!.window.nextCursor!))
    expect(pages.flatMap(page => page.log)).toEqual(full.log)
    expect(pages.toReversed().flatMap(page => page.events)).toEqual(full.events)
    expect(pages.toReversed().flatMap(page => page.publicEventArchive)).toEqual(full.publicEventArchive)
    for (const page of pages) {
      const eventOccurrences = new Set(page.events.map(event => event.occurrenceId))
      for (const log of page.log) {
        if (log.sourceEvent) expect(eventOccurrences.has(log.sourceEvent.occurrenceId)).toBe(true)
      }
      const rows = buildReplayActionLogPresentation({
        events: page.events, publicEventArchive: page.publicEventArchive, stateLog: page.log,
        currentRound: canonical.round, locale: 'en', replayFilter: 'all',
        playerNames: Object.fromEntries(canonical.players.map(player => [player.id, player.name])),
        actionNames: Object.fromEntries(canonical.actionSpaces.map(space => [space.id, space.nameKey])),
      }).timelineBuckets.flatMap(bucket => bucket.rows)
      expect(rows.filter(row => row.kind === 'stateLog' && row.logEntry.sourceEvent)).toEqual([])
    }
    for (const field of ['logRecords', 'eventRecords', 'archiveRecords'] as const) {
      const ids = pages.flatMap(page => page.window[field].map(record => record.recordId))
      expect(new Set(ids).size).toBe(ids.length)
    }
    expect(frameHash(canonical as unknown as JsonValue)).toBe(beforeHash)
    expect(session.createSessionPrivateCursor()).toEqual(beforeCursor)
  })

  it('projects both participant roles after rename while retaining raw parameter versions and rejecting stale branches', () => {
    const session = setup()
    session.state.players.forEach(player => { player.name = 'Same' })
    session.loadState({ ...session.state, log: [{ key: 'transfer', params: { fromPlayer: 'Same', fromPlayerId: 'p1', toPlayer: 'Same', toPlayerId: 'p2', item: '小麦🌾' } }] })
    const raw = session.withCtx(() => serializeState(session.state, {}))
    const branch = describeHistory(raw).branchId
    session.updatePlayerName(0, 'Left')
    session.updatePlayerName(1, 'Right')
    const current = session.withCtx(() => serializeState(session.state, {}))
    expect(buildServerHistoryPage(current, ['p1'])).toEqual(buildRoomHistoryPage(current, ['p1']))
    expect(buildRoomHistoryPage(current, ['p1']).log[0]).toMatchObject({ params: { fromPlayer: 'Left', toPlayer: 'Right' } })
    expect(session.state.log[0]).toMatchObject({ params: { fromPlayer: 'Same', toPlayer: 'Same' } })
    expect(describeHistory(current).branchId).toBe(branch)
    addActions(session, 1)
    expect(() => buildRoomHistoryPage(session.withCtx(() => serializeState(session.state, {})), ['p1'], JSON.stringify({ branchId: branch, beforeGroup: 'old' }))).toThrow(HistoryBranchChangedError)
  })
  it('retains explicit playerRefs with duplicate names through JSON recovery and name projection', () => {
    const session = setup()
    session.state.players.forEach(player => { player.name = 'Same' })
    session.loadState({ ...session.state, log: [{ key: 'log.cardPassed',
      playerRefs: { fromPlayer: 'p1', toPlayer: 'p2' },
      params: { fromPlayer: 'Same', toPlayer: 'Same', cardId: 'A075_HouseExtension' } }] })
    const saved = JSON.parse(JSON.stringify(serializeSessionSnapshot(session.state, session)))
    const restarted = new GameSession(rehydrateState(saved))
    restarted.updatePlayerName(0, 'Left')
    restarted.updatePlayerName(1, 'Right')
    const raw = restarted.withCtx(() => serializeState(restarted.state, {}))
    expect(buildRoomHistoryPage(raw, ['p1']).log[0]).toMatchObject({ params: { fromPlayer: 'Left', toPlayer: 'Right' } })
    expect(raw.log[0]!.params).toMatchObject({ fromPlayer: 'Same', toPlayer: 'Same' })
  })

  it('gives explicit semantic actor identity precedence over ambiguous event hints', () => {
    const session = setup()
    session.state.players.forEach(player => { player.name = 'Same' })
    const event: GameEvent = { schemaVersion: 1, id: 'renovated', seq: 1, round: 1, phase: 'work',
      type: 'farm.renovated', visibility: 'public', actorPlayerId: 'p1', playerId: 'p2',
      sourceActionId: 'renovate-house', from: 'wood', to: 'clay', rooms: [{ row: 0, col: 0 }] }
    session.loadState({ ...session.state, log: eventsToLogEntries([event], { playerNames: { p1: 'Same', p2: 'Same' } }) })
    serializeSessionSnapshot(session.state, session)
    session.updatePlayerName(0, 'Actor')
    session.updatePlayerName(1, 'Target')
    const raw = session.withCtx(() => serializeState(session.state, {}))
    expect(raw.log[0]).toMatchObject({ playerId: 'p1', params: { player: 'Same' } })
    expect(buildRoomHistoryPage(raw, ['p1']).log[0]).toMatchObject({ params: { player: 'Actor' } })
  })

  it('keeps generated name provenance for empty connection names and marks chosen names literal', () => {
    const session = setup()
    session.updatePlayerName(0, '')
    const raw = session.withCtx(() => serializeState(session.state, {}))
    const generated = withRoomParticipantNames({ players: [{ playerIndex: 0, name: '' }] }, raw)
    expect(generated.players[0]).toMatchObject({ name: 'Player 1', nameIsDefault: true })
    const chosen = withRoomParticipantNames({ players: [{ playerIndex: 0, name: 'Player 6' }] }, raw)
    expect(chosen.players[0]).toMatchObject({ name: 'Player 6', nameIsDefault: false })
    expect(raw.players[0]).toMatchObject({ name: 'Player 1', nameIsDefault: true })
  })

  it('filters hidden canceled events before paging and binds cursors to the viewer', () => {
    const session = setup()
    addActions(session, 28)
    const owner = session.state.players[0]!
    owner.minorHand = ['D036_BreedRegistry']
    const hidden: GameEvent = { schemaVersion: 1, id: 'hidden-card', seq: 200, round: 1, phase: session.state.roundPhase,
      type: 'card.triggered', visibility: 'public', actorPlayerId: owner.id, cardId: 'D036_BreedRegistry' }
    const visible: GameEvent = { schemaVersion: 1, id: 'visible-gain', seq: 201, round: 1, phase: session.state.roundPhase,
      type: 'resource.moved', visibility: 'public', actorPlayerId: owner.id, resources: { wood: 1 },
      from: { kind: 'supply' }, to: { kind: 'player', playerId: owner.id }, reason: 'gain' }
    session.loadState({ ...session.state, log: [{ key: 'card', params: { card: 'D036_BreedRegistry' } }, ...session.state.log] })
    session.state.publicEventArchive = [...session.state.publicEventArchive, {
      schemaVersion: 1, id: 'cancel-hidden', packetSeq: 200, type: 'publicEvents.canceled', reason: 'undoStep',
      previousMaxSeq: 201, nextMaxSeq: 199, canceledEventIds: [hidden.id, visible.id], canceledSeqs: [200, 201], canceledEvents: [hidden, visible],
    }]
    const raw = session.withCtx(() => serializeState(session.state, {}))
    const ownerPage = buildRoomHistoryPage(raw, ['p1'])
    const other = buildRoomHistoryPage(raw, ['p2'])
    expect(JSON.stringify(other)).not.toContain('D036_BreedRegistry')
    expect(JSON.stringify(other)).not.toContain('hidden-card')
    expect(JSON.stringify(other)).toContain('visible-gain')
    expect(other).not.toHaveProperty('privateEvents')
    expect(() => buildRoomHistoryPage(raw, ['p2'], ownerPage.window.nextCursor!)).toThrow(HistoryBranchChangedError)
    expect(ownerPage.publicEventArchive.at(-1)).toMatchObject({ canceledEvents: [hidden, visible] })
  })

  it('rejects old pagination after undo, retains cancellation payloads and distinguishes reused sequence numbers', () => {
    const session = setup()
    addActions(session, 28)
    const raw = session.withCtx(() => serializeState(session.state, {}))
    const before = buildRoomHistoryPage(raw, ['p1'])
    expect(session.undoAction().ok).toBe(true)
    const undone = session.withCtx(() => serializeState(session.state, {}))
    expect(() => buildRoomHistoryPage(undone, ['p1'], before.window.nextCursor!)).toThrow(HistoryBranchChangedError)
    expect(buildRoomHistoryPage(undone, ['p1']).publicEventArchive.some(packet => packet.type === 'publicEvents.canceled')).toBe(true)
    addActions(session, 1)
    const replaced = session.withCtx(() => serializeState(session.state, {}))
    const pages = [buildRoomHistoryPage(replaced, ['p1'])]
    while (pages.at(-1)!.window.nextCursor) pages.push(buildRoomHistoryPage(replaced, ['p1'], pages.at(-1)!.window.nextCursor!))
    expect(pages.toReversed().flatMap(page => page.publicEventArchive)).toEqual(session.buildSyncPayload(session.getState(), ['p1']).state.publicEventArchive)
    const ids = pages.flatMap(page => page.window.archiveRecords.map(record => record.recordId))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it.each(['postgres', 'memory'])('retains groups, exact raw values and renamed participant roles through %s recovery', async (adapter) => {
    const db = adapter === 'postgres' ? await createTestDatabase() : undefined
    try {
      const persistence = db ? new PostgresRoomPersistence(db) : new InMemoryRoomPersistence()
      const session = setup()
      addActions(session, 28)
      const [left, right] = session.state.players
      const privateCursor = session.createSessionPrivateCursor()
      session.loadState({ ...session.state, log: [{ key: 'transfer', params: { fromPlayer: left!.name, toPlayer: right!.name } }, ...session.state.log] })
      session.restoreSessionPrivateCursor(privateCursor)
      serializeSessionSnapshot(session.state, session)
      session.updatePlayerName(0, 'Renamed left')
      session.updatePlayerName(1, 'Renamed right')
      const saved = serializeSessionSnapshot(session.state, session)
      const before = buildRoomHistoryPage(saved.frame, ['p1'])
      await persistence.save('page-room', saved, { createdBy: null, maxPlayers: 2, status: 'playing', players: [], customCardDbIds: [] })
      const loaded = (await persistence.load('page-room'))!.serialized!
      expect(frameHash(loaded.frame as unknown as JsonValue)).toBe(frameHash(saved.frame as unknown as JsonValue))
      const restarted = new GameSession(rehydrateState(loaded))
      const raw = restarted.withCtx(() => serializeState(restarted.state, {}))
      const page = buildRoomHistoryPage(raw, ['p1'])
      expect(page.window).toEqual(before.window)
      expect(page.log[0]).toMatchObject({ params: { fromPlayer: 'Renamed left', toPlayer: 'Renamed right' } })
      expect(page.window.operationGroupIds).toHaveLength(20)
      expect(page.window.nextCursor).toBeTruthy()
      expect(restarted.state.log[0]).toEqual(saved.state.log[0])
      const older = buildRoomHistoryPage(raw, ['p1'], page.window.nextCursor!)
      expect(page.log.length + older.log.length).toBe(raw.log.length)
      addActions(restarted, 2)
      const appended = restarted.withCtx(() => serializeState(restarted.state, {}))
      expect(buildRoomHistoryPage(appended, ['p1']).window.branchId).toBe(page.window.branchId)
      expect(buildRoomHistoryPage(appended, ['p1'], page.window.nextCursor!).log).toEqual(older.log)
      restarted.dispose()
      session.dispose()
    } finally { await db?.close() }
  })

})

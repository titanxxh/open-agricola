import { afterEach, describe, expect, it } from 'vitest'
import { createWorkSession } from './_helpers/session-fixtures'
import { emptyResources } from '../../shared/session/state-bootstrap'
import type { GameState } from '../../shared/contract/types'
import { GameSession } from '../game/authoritative-session'
import { rehydrateState, serializeSessionSnapshot } from '../../shared/session/serialization'
import { assertRejectedUnchanged, assertUndoRestored, undoRuleSnapshot } from './_helpers/negative-rule-audit'
import { readCardResourceStats } from '../../shared/cards/helpers/card-state'
import { requireActiveCardRegistry } from '../../shared/cards/active-registry'
import { confirmPlayerSwitch } from './_helpers/pending-confirms'
import '../../shared/cards/C/C037_DwellingMound'
import '../../shared/cards/A/A002_ShiftingCultivation'
import '../../shared/cards/A/A018_WheelPlow'
import '../../shared/cards/A/A100_Curator'
import '../../shared/cards/A/A110_Roughcaster'
import '../../shared/cards/A/A116_WoodCutter'
import '../../shared/cards/A/A125_Priest'
import '../../shared/cards/B/B119_Lumberjack'
import '../../shared/cards/C/C123_Freemason'
import '../../shared/cards/B/B019_MoldboardPlow'
import '../../shared/cards/D/D042_EducationBonus'
import '../../shared/cards/F/F048_GoldenRose'

const sessions: ReturnType<typeof createWorkSession>[] = []
afterEach(() => { sessions.splice(0).forEach(session => session.dispose()) })

const winterSession = (configure?: (state: GameState) => void) => {
  const session = createWorkSession({ seed: 354, options: { enableThroughTheSeasons: true }, configure: state => {
    state.throughTheSeasons = { startSeason: 'winter', currentSeason: 'winter' }
    state.players.forEach((player, index) => {
      player.resources = { ...emptyResources, food: index === 0 ? 1 : 0 }
      player.minorHand = ['__test_placeholder__']
      player.occupationHand = ['__test_placeholder__']
    })
    configure?.(state)
  } })
  sessions.push(session)
  return session
}

const restore = (session: GameSession) => {
  const snapshot = serializeSessionSnapshot(session.state, session)
  const recovered = new GameSession(rehydrateState(JSON.parse(JSON.stringify(snapshot))))
  sessions.push(recovered)
  expect(recovered.getState().interaction).toEqual(session.getState().interaction)
  expect(recovered.state.events).toEqual(session.state.events)
  expect(recovered.state.log).toEqual(session.state.log)
  expect(recovered.getState().scores).toEqual(session.getState().scores)
  return recovered
}

describe('winter price of a plow a card forces', () => {
  it.each([
    [2, false, []], [3, true, []], [0, false, ['F048_GoldenRose']], [1, true, ['F048_GoldenRose']],
  ] as [number, boolean, string[]][])('A002 Shifting Cultivation with %i food can be played in winter: %s, with %j', (food, playable, played) => {
    const session = winterSession(state => {
      state.players[0]!.minorHand = ['A002_ShiftingCultivation']
      state.players[0]!.minorPlayed = played
      state.players[0]!.resources.food = food
    })
    let response = session.takeAction(0, 'meeting-place')
    if (response.state.players[0]!.minorHand.length > 0 && response.interaction.stateId === 'wait') {
      const improvement = response.interaction.request.options?.find(option => option.value.startsWith('action-improvement-'))
      if (improvement) response = session.resolveChoice(0, improvement.value)
    }
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.minorHand.includes('A002_ShiftingCultivation')).toBe(!playable)
    expect(response.state.players[0]!.resources.food).toBe(playable ? 1 : food)
    expect(response.interaction.stateId === 'wait' && response.interaction.request.kind === 'engine-blocked').toBe(false)
    if (!playable) return

    response = session.commitSelectionChoice(0, { tile: { row: 0, col: 1 } })
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.food).toBe(0)
    expect(response.state.players[0]!.fields).toEqual([{ row: 0, col: 1, stacks: [] }])
  })

  it.each([[0, 0], [1, 1]])('D042 Education Bonus with %i food left plows %i field in winter without blocking', (food, fields) => {
    const session = winterSession(state => {
      const player = state.players[0]!
      player.minorPlayed = ['D042_EducationBonus']
      player.occupationPlayed = ['A110_Roughcaster', 'A100_Curator', 'C123_Freemason', 'A116_WoodCutter', 'B119_Lumberjack']
      player.occupationHand = ['A125_Priest']
      player.resources.food = food + 1
    })
    let response = session.takeAction(0, 'lessons')
    expect(response.ok, response.error).toBe(true)
    if (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'farm-select') {
      response = session.commitSelectionChoice(0, { tile: { row: 0, col: 1 } })
    }
    expect(response.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
    expect(response.state.players[0]!.fields).toHaveLength(fields)
    expect(response.state.players[0]!.resources.food).toBe(0)
  })
})

describe('winter plow payment explanation', () => {
  it('protects a pending plow payment from supply discard', () => {
    const session = winterSession(state => {
      state.players[0]!.resources.wood = 1
      state.players[0]!.activeModifiers = [{
        type: 'trade', cardId: 'TEST_WoodForPlowFood', appliesTo: ['plow'],
        from: { wood: 1 }, to: { food: 1 }, max: 1,
      }]
    })
    expect(session.takeAction(0, 'farmland').ok).toBe(true)
    const pending = session.commitSelectionChoice(0, { tile: { row: 0, col: 0 } })
    expect(pending.ok, pending.error).toBe(true)
    if (pending.interaction.stateId !== 'wait' || pending.interaction.request.kind !== 'choice') {
      throw new Error('expected plow payment choices')
    }
    expect(pending.interaction.promptKey).toBe('prompt.selectPayment')
    expect(pending.interaction.anytimeActions.some(action => action.id === 'discard-goods')).toBe(false)
    for (let attempt = 0; attempt < 2; attempt++) {
      assertRejectedUnchanged(session, () => session.takeAnytimeAction(0, 'discard-goods'))
    }
    const payment = pending.interaction.request.options.find(option => {
      const resources = option.labelParams?.resourcesPaid
      return resources && typeof resources === 'object' && 'food' in resources && resources.food === 1
    })
    if (!payment) throw new Error('expected the food payment')
    const done = session.resolveChoice(0, payment.value)
    expect(done.ok, done.error).toBe(true)
    expect(done.state.players[0]!.resources).toMatchObject({ food: 0, wood: 1 })
    expect(done.state.players[0]!.fields).toEqual([{ row: 0, col: 0, stacks: [] }])
    expect(done.state.events).toContainEqual(expect.objectContaining({ type: 'farm.fieldPlowed' }))
    expect(done.state.log).toContainEqual(expect.objectContaining({ key: 'log.actionDetail' }))
    expect(done.scores?.[0]?.total).toBe(pending.scores![0]!.total + 1)
  })

  it.each(['A018_WheelPlow', 'B019_MoldboardPlow'])('completes a satisfied host after %s plows the final plot without another payment', card => {
    const session = winterSession(state => {
      const player = state.players[0]!
      player.minorPlayed = [card]
      if (card === 'B019_MoldboardPlow') player.cardStates[card] = { stack: ['field', 'field'] }
      for (let row = 0; row < 3; row++) for (let col = 0; col < 5; col++) {
        if (player.roomTiles.some(tile => tile.row === row && tile.col === col) || (row === 0 && col === 4)) continue
        player.fields.push({ row, col, stacks: [] })
      }
    })
    expect(session.state.players[0]!.fields).toHaveLength(12)
    let offered = session.takeAction(0, 'farmland')
    for (let step = 0; step < 4 && offered.interaction.stateId === 'wait' &&
      (offered.interaction.request.kind === 'choice' || offered.interaction.request.kind === 'select-trigger'); step++) {
      const accept = offered.interaction.request.options.find(option => option.value !== '__skip__' && option.value !== '__pass__')
      if (!accept) throw new Error('Missing plow offer')
      offered = session.resolveChoice(0, accept.value)
    }
    expect(offered.interaction).toMatchObject({ stateId: 'wait', sourceCard: card, request: { kind: 'farm-select' } })
    const done = session.commitSelectionChoice(0, { tile: { row: 0, col: 4 } })
    expect(done.ok, done.error).toBe(true)
    expect(done.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
    expect(done.state.players[0]!.fields).toHaveLength(13)
    expect(done.state.players[0]!.resources.food).toBe(0)
    expect(done.state.events.filter(event => event.type === 'farm.fieldPlowed')).toEqual([
      expect.objectContaining({ sourceCardId: card, sourceActionId: 'farmland',
        fields: [{ playerId: 'p1', row: 0, col: 4 }], payment: {
          resources: { food: 1 }, seasonalAdjustments: [{ season: 'winter', resources: { food: 1 } }],
        } }),
    ])
    expect(done.state.events.filter(event => event.type === 'resource.paid')).toHaveLength(0)
    expect(done.state.log.filter(entry => entry.key === 'log.actionDetail')).toHaveLength(1)
    expect(done.scores).toHaveLength(2)
  })

  it.each([1, 2])("does not satisfy the host with another player's plowed field when starting with %i food", food => {
    const session = winterSession(state => {
      state.players[0]!.resources.food = food
      state.players[1]!.resources.food = 1
    })
    session.withCtx(() => requireActiveCardRegistry('plow owner regression').registerListener({
      id: 'test:another-player-field-before-host', actionSpaces: ['farmland'], phases: ['before'], mandatory: true,
      handler: ({ player }) => player.id !== 'p1' ? undefined : {
        flow: { type: 'seq', children: [
          { type: 'leaf', actionId: 'plow', targetPlayerId: 'p2' },
          { type: 'leaf', actionId: 'pay', params: { food: 1 } },
        ] },
      },
    }))
    session.takeAction(0, 'farmland')
    const offered = confirmPlayerSwitch(session)
    expect(offered.interaction).toMatchObject({ stateId: 'wait', playerIndex: 1, request: { kind: 'farm-select' } })
    if (food === 1) {
      const { interaction } = offered
      if (interaction.stateId !== 'wait' || interaction.request.kind !== 'farm-select' ||
        interaction.request.farm.farmType !== 'plow') throw new Error('expected a plow selection')
      const tiles = interaction.request.farm.selectableTiles
      expect(tiles.length).toBeGreaterThan(1)
      for (const tile of tiles.slice(0, -1)) {
        const rejected = session.commitSelectionChoice(1, { tile })
        expect(rejected).toMatchObject({ ok: false, error: 'commandRejected' })
        expect(rejected.state.players.map(player => player.resources.food)).toEqual([1, 1])
        expect(rejected.state.players[1]!.fields).toHaveLength(0)
      }
      const restored = session.commitSelectionChoice(1, { tile: tiles.at(-1)! })
      expect(restored).toMatchObject({ ok: true, interaction: { stateId: 'idle' } })
      expect(restored.state.players.map(player => player.resources.food)).toEqual([1, 1])
      expect(restored.state.events.some(event => event.type === 'farm.fieldPlowed')).toBe(false)
      expect(session.getActionAvailability(0).farmland).toBe(false)
      expect(session.takeAction(0, 'forest').ok).toBe(true)
      return
    }
    let own = session.commitSelectionChoice(1, { tile: { row: 0, col: 0 } })
    if (own.interaction.stateId === 'wait' && own.interaction.request.kind === 'confirm-player-switch') {
      own = confirmPlayerSwitch(session)
    }
    expect(own.ok, own.error).toBe(true)
    expect(own.interaction).toMatchObject({ playerIndex: 0, request: { kind: 'farm-select', farm: { farmType: 'plow' } } })
    expect(own.state.players[0]!.fields).toHaveLength(0)
    expect(own.state.players[0]!.resources.food).toBe(1)
    expect(own.state.players[1]!.fields).toHaveLength(1)
    expect(own.state.events.filter(event => event.type === 'farm.fieldPlowed')).toEqual([
      expect.objectContaining({ fields: [{ playerId: 'p2', row: 0, col: 0 }] }),
    ])
  })

  it('explains the extra food in the same log as the actual payment and plowed field', () => {
    const session = winterSession()
    const other = structuredClone(session.state.players[1])
    const beforeScores = session.getState().scores!
    const entered = session.takeAction(0, 'farmland')
    expect(entered.ok, entered.error).toBe(true)
    expect(entered.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'farm-select' } })
    const done = session.commitSelectionChoice(0, { tile: { row: 0, col: 0 } })
    expect(done.ok, done.error).toBe(true)
    expect(done.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
    expect(done.state.players[0]!.resources.food).toBe(0)
    expect(done.state.players[0]!.fields).toEqual([{ row: 0, col: 0, stacks: [] }])
    expect(done.state.players[1]).toEqual(other)
    expect(done.scores![0]!.total).toBe(beforeScores[0]!.total + 1)
    expect(done.scores![1]).toEqual(beforeScores[1])
    expect(done.state.events.filter(event => event.type === 'farm.fieldPlowed')).toEqual([
      expect.objectContaining({ sourceActionId: 'farmland', payment: {
        resources: { food: 1 }, seasonalAdjustments: [{ season: 'winter', resources: { food: 1 } }],
      } }),
    ])
    expect(done.state.events.filter(event => event.type === 'resource.paid' || event.type === 'action.detailLogged')).toHaveLength(0)
    expect(done.state.log.filter(entry => entry.key === 'log.actionDetail')).toEqual([
      expect.objectContaining({ params: expect.objectContaining({ detailParts: {
        costs: { food: 1 }, effects: { plow: 1 },
        seasonalAdjustments: [{ season: 'winter', resources: { food: 1 } }],
      } }) }),
    ])
    expect(done.state.players.every(player => !Object.keys(player.cardStates).some(id => id.startsWith('through-the-seasons:')))).toBe(true)
  })

  it('rejects a missing food payment before placing a worker or adding a field', () => {
    const session = winterSession(state => { state.players[0]!.resources.food = 0 })
    assertRejectedUnchanged(session, () => session.takeAction(0, 'farmland'))
    expect(session.state.events.filter(event => event.type === 'farm.fieldPlowed' || event.type === 'resource.paid')).toHaveLength(0)
  })

  it.each(['spring', 'disabled'] as const)('does not charge or explain a winter cost in %s', mode => {
    const session = winterSession(state => {
      if (mode === 'spring') state.throughTheSeasons = { startSeason: 'winter', currentSeason: 'spring' }
      else state.enableThroughTheSeasons = false
    })
    expect(session.takeAction(0, 'farmland').ok).toBe(true)
    const done = session.commitSelectionChoice(0, { tile: { row: 0, col: 0 } })
    expect(done.ok, done.error).toBe(true)
    expect(done.state.players[0]!.resources.food).toBe(1)
    expect(done.state.events.find(event => event.type === 'farm.fieldPlowed')?.payment).toBeUndefined()
    expect(done.state.log.filter(entry => entry.key === 'log.actionDetail')).toEqual([
      expect.objectContaining({ params: expect.objectContaining({ detailParts: { effects: { plow: 1 } } }) }),
    ])
  })

  it('does not attribute a surcharge canceled by another cost adjustment', () => {
    const session = winterSession()
    session.actionHooks.register({ id: 'test:free-plow-food', actions: ['plow'], phases: ['computeCosts'],
      handler: () => ({ costs: { food: -1 } }) })
    expect(session.takeAction(0, 'farmland').ok).toBe(true)
    const done = session.commitSelectionChoice(0, { tile: { row: 0, col: 0 } })
    expect(done.ok, done.error).toBe(true)
    expect(done.state.players[0]!.resources.food).toBe(1)
    expect(done.state.events.find(event => event.type === 'farm.fieldPlowed')?.payment).toBeUndefined()
    expect(done.state.log.filter(entry => entry.key === 'log.actionDetail')).toEqual([
      expect.objectContaining({ params: expect.objectContaining({ detailParts: { effects: { plow: 1 } } }) }),
    ])
  })

  it('separates the winter surcharge from an existing card cost', () => {
    const session = winterSession(state => {
      state.players[0]!.resources.food = 2
      state.players[0]!.minorPlayed = ['C037_DwellingMound']
    })
    expect(session.takeAction(0, 'farmland').ok).toBe(true)
    const done = session.commitSelectionChoice(0, { tile: { row: 0, col: 0 } })
    expect(done.ok, done.error).toBe(true)
    expect(done.state.players[0]!.resources.food).toBe(0)
    expect(done.state.events.find(event => event.type === 'farm.fieldPlowed')?.payment).toEqual({
      resources: { food: 2 }, seasonalAdjustments: [{ season: 'winter', resources: { food: 1 } }],
    })
    expect(readCardResourceStats(done.state.players[0]!, 'C037_DwellingMound')?.paid).toEqual({ food: 1 })
    expect(Object.keys(done.state.players[0]!.cardStates).some(id => id.startsWith('through-the-seasons:'))).toBe(false)
  })

  it('restores pending and committed facts, rejects an invalid tile, and records exactly one retry after undo', () => {
    let session = winterSession()
    const before = undoRuleSnapshot(session.getState())
    expect(session.takeAction(0, 'farmland').ok).toBe(true)
    session = restore(session)
    assertRejectedUnchanged(session, () => session.commitSelectionChoice(1, { tile: { row: 0, col: 0 } }))
    assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, { tile: { row: 2, col: 0 } }))
    expect(session.commitSelectionChoice(0, { tile: { row: 0, col: 0 } }).ok).toBe(true)
    session = restore(session)
    assertUndoRestored(before, session.undoAction())
    expect(session.state.events.filter(event => event.type === 'farm.fieldPlowed')).toHaveLength(0)
    expect(session.takeAction(0, 'farmland').ok).toBe(true)
    const done = session.commitSelectionChoice(0, { tile: { row: 0, col: 0 } })
    expect(done.ok, done.error).toBe(true)
    expect(done.state.players[0]!.resources.food).toBe(0)
    expect(done.state.events.filter(event => event.type === 'farm.fieldPlowed')).toHaveLength(1)
    expect(done.state.log.filter(entry => entry.key === 'log.actionDetail')).toHaveLength(1)
  })
})

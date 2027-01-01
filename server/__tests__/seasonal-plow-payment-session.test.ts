import { afterEach, describe, expect, it } from 'vitest'
import { createWorkSession } from './_helpers/session-fixtures'
import { emptyResources } from '../../shared/session/state-bootstrap'
import type { GameState } from '../../shared/contract/types'
import { GameSession } from '../game/authoritative-session'
import { rehydrateState, serializeSessionSnapshot } from '../../shared/session/serialization'
import { assertRejectedUnchanged, assertUndoRestored, undoRuleSnapshot } from './_helpers/negative-rule-audit'
import { assertContinueLocked } from './_helpers/session-assertions'
import { readCardResourceStats } from '../../shared/cards/helpers/card-state'
import { requireActiveCardRegistry } from '../../shared/cards/active-registry'
import { confirmPlayerSwitch } from './_helpers/pending-confirms'
import { sessionOptions } from './_helpers/card-regression-session'
import { turnIntoFood } from './_helpers/single-card-session'
import '../../shared/cards/C/C037_DwellingMound'
import '../../shared/cards/A/A002_ShiftingCultivation'
import '../../shared/cards/A/A018_WheelPlow'
import '../../shared/cards/A/A100_Curator'
import '../../shared/cards/A/A110_Roughcaster'
import '../../shared/cards/A/A116_WoodCutter'
import '../../shared/cards/A/A125_Priest'
import '../../shared/cards/B/B119_Lumberjack'
import '../../shared/cards/C/C091_PlowHero'
import '../../shared/cards/C/C115_Sower'
import '../../shared/cards/C/C123_Freemason'
import '../../shared/cards/B/B019_MoldboardPlow'
import '../../shared/cards/B/B080_HardPorcelain'
import '../../shared/cards/D/D042_EducationBonus'
import '../../shared/cards/D/D090_PlowMaker'
import '../../shared/cards/D/D124_Emissary'
import '../../shared/cards/D/D159_ReedSeller'
import '../../shared/cards/F/F020_IronPlow'
import '../../shared/cards/F/F048_GoldenRose'
import '../../shared/cards/G/G019_ScrapyardPlow'
import '../../shared/cards/H/H125_Dockworker'
import '../../shared/cards/classic/CFL/CFL036_VegetableSeller'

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

type UndoHistory = ReturnType<GameSession['createSessionPrivateCursor']>['history']

const withHistory = (session: GameSession, retain: (history: UndoHistory) => UndoHistory) => {
  const cursor = session.createSessionPrivateCursor()
  session.restoreSessionPrivateCursor({ ...cursor, history: retain(cursor.history), actionStartIndex: null })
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

describe('Farmland after a card plow took the last food in winter', () => {
  const GRAIN = { goods: { grain: 1 }, improvements: [] as string[] }
  const VEGETABLE = { goods: { vegetable: 1 }, improvements: ['Major_Fireplace1'] }
  const NOTHING = { goods: {}, improvements: [] as string[] }
  const WOOD = { goods: { wood: 1 }, improvements: [] as string[] }

  const plowWithCard = (card: string, { goods, improvements }: typeof GRAIN | typeof VEGETABLE | typeof NOTHING | typeof WOOD, obstacle?: 'full farm' | 'veto') => {
    const session = winterSession(state => {
      const player = state.players[0]!
      player.occupationPlayed = [card]
      player.improvements = [...improvements]
      Object.assign(player.resources, { food: 2, ...goods })
      if (obstacle !== 'full farm') return
      for (let row = 0; row < 3; row++) for (let col = 0; col < 5; col++) {
        if (player.roomTiles.some(tile => tile.row === row && tile.col === col) || (row === 0 && col === 4)) continue
        player.fields.push({ row, col, stacks: [] })
      }
    })
    if (obstacle === 'veto') session.withCtx(() => requireActiveCardRegistry('plow veto').registerListener({
      id: 'test:one-field', cardIds: [card], actions: ['plow'], phases: ['isDoable'],
      handler: ({ player }) => player.fields.length > 0 ? { doable: false } : undefined,
    }))
    const offer = session.takeAction(0, 'farmland')
    expect(offer.interaction.sourceCard).toBe(card)
    if (offer.interaction.stateId !== 'wait' || offer.interaction.request.kind !== 'choice') throw new Error('expected the card offer')
    session.resolveChoice(0, offer.interaction.request.options.find(option => option.value !== '__skip__')!.value)
    const before = session.state.players[0]!.fields.length
    const response = session.commitSelectionChoice(0, { tile: { row: 0, col: 4 } })
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.food).toBe(0)
    expect(response.state.players[0]!.fields).toHaveLength(before + 1)
    return { session, response }
  }

  it.each([
    ['D090_PlowMaker', GRAIN], ['D090_PlowMaker', VEGETABLE], ['C091_PlowHero', GRAIN], ['C091_PlowHero', VEGETABLE],
  ] as const)('%s leaves a window to convert %j and plow the Farmland field', (card, seat) => {
    const recovered = restore(plowWithCard(card, seat).session)
    assertContinueLocked(recovered)
    const menu = recovered.takeAnytimeAction(0, 'exchange')
    if (menu.interaction.stateId !== 'wait' || menu.interaction.request.kind !== 'choice') throw new Error('expected the exchange menu')
    recovered.resolveChoice(0, menu.interaction.request.options[0]!.value)
    expect(recovered.state.players[0]!.resources.food).toBeGreaterThan(0)
    expect(recovered.getState().interaction).toMatchObject({ request: { options: [{ value: 'continue', labelKey: 'ui.interactionContinue' }] } })
    const plow = recovered.resolveChoice(0, 'continue')
    expect(plow.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'farm-select', farm: { farmType: 'plow' } } })
    const done = recovered.commitSelectionChoice(0, { tile: { row: 0, col: 3 } })
    expect(done.ok, done.error).toBe(true)
    expect(done.state.players[0]!.fields).toHaveLength(2)
    expect(done.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
  })

  it('takes the player who converts nothing back to the card offer through undo', () => {
    const session = restore(plowWithCard('D090_PlowMaker', GRAIN).session)
    expect(session.undoStep(0).interaction).toMatchObject({ request: { kind: 'farm-select', farm: { farmType: 'plow' } } })
    const offer = session.undoStep(0)
    expect(offer.interaction.sourceCard).toBe('D090_PlowMaker')
    expect(offer.state.players[0]!.resources).toMatchObject({ food: 2, grain: 1 })
    session.resolveChoice(0, '__skip__')
    const done = session.commitSelectionChoice(0, { tile: { row: 0, col: 4 } })
    expect(done.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
    expect(done.state.players[0]!.fields).toHaveLength(1)
    expect(done.state.players[0]!.resources).toMatchObject({ food: 1, grain: 1 })
  })

  it.each([
    ['no entry', () => [], false],
    ['no action start', (history: UndoHistory) => history.slice(-1).map(entry => ({ ...entry, actionStart: false })), true],
  ] as const)('ends the action with one field when the undo history holds %s', (_case, retain, canStep) => {
    const session = withHistory(plowWithCard('D090_PlowMaker', GRAIN).session, retain)
    const window = session.getState()
    expect(window.interaction.allowedCommands.filter(command => command.startsWith('undo'))).toEqual(canStep ? ['undoStep'] : [])
    expect(window.interaction).toMatchObject({ request: { options: [{ value: 'continue', labelKey: 'ui.interactionContinue' }] } })
    const ended = session.resolveChoice(0, 'continue')
    expect(ended.ok, ended.error).toBe(true)
    expect(ended.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
    expect(ended.state.players[0]!.fields).toHaveLength(1)
    expect(ended.state.players[0]!.resources).toMatchObject({ food: 0, grain: 1 })
  })

  const reachWindow = (card: 'F020_IronPlow' | 'G019_ScrapyardPlow', grain: number) => {
    const session = winterSession(state => {
      const player = state.players[0]!
      player.occupationPlayed = ['D090_PlowMaker']
      player.minorPlayed = [card]
      player.minorHand = ['A002_ShiftingCultivation']
      Object.assign(player.resources, { food: 2, grain })
    })
    let response = session.takeAction(0, 'farmland')
    for (let step = 0; step < 10 && response.interaction.promptKey !== 'ui.interactionBeforeAnytime'; step++) {
      if (response.interaction.stateId !== 'wait') throw new Error('expected a prompt')
      const request = response.interaction.request
      response = request.kind === 'farm-select'
        ? session.commitSelectionChoice(0, { tile: request.farm.selectableTiles[0] })
        : session.resolveChoice(0, request.options!.find(option => !option.disabled && !['__skip__', '__pass__'].includes(option.value))!.value)
      expect(response.ok, response.error).toBe(true)
    }
    expect(response.interaction.promptKey).toBe('ui.interactionBeforeAnytime')
    expect(response.state.players[0]!.fields).toHaveLength(1)
    return session
  }
  it.each(['F020_IronPlow', 'G019_ScrapyardPlow'] as const)('keeps continue closed when %s left two plows without food and the player cancels the exchange', card => {
    const session = restore(reachWindow(card, 1))
    assertContinueLocked(session)
    expect(session.takeAnytimeAction(0, 'exchange').ok).toBe(true)
    expect(session.resolveChoice(0, 'cancel').ok).toBe(true)
    assertContinueLocked(restore(session))
  })

  it.each(['F020_IronPlow', 'G019_ScrapyardPlow'] as const)('ends the action when %s left two plows without food and no undo history', card => {
    const session = withHistory(restore(reachWindow(card, 1)), () => [])
    let ended = session.resolveChoice(0, 'continue')
    if (ended.interaction.stateId === 'wait' && ended.interaction.request.kind === 'choice') ended = session.resolveChoice(0, '__skip__')
    expect(ended.ok, ended.error).toBe(true)
    expect(ended.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
    expect(ended.state.players[0]!.fields).toHaveLength(1)
    expect(ended.state.players[0]!.resources).toMatchObject({ food: 0, grain: 1 })
  })

  it('asks again before the second F020_IronPlow field while grain is left', () => {
    const session = restore(reachWindow('F020_IronPlow', 2))
    for (const fields of [2, 3]) {
      expect(session.getState().interaction.promptKey).toBe('ui.interactionBeforeAnytime')
      const menu = session.takeAnytimeAction(0, 'exchange')
      if (menu.interaction.stateId !== 'wait' || menu.interaction.request.kind !== 'choice') throw new Error('expected the exchange menu')
      const exchanged = session.resolveChoice(0, `bulk:${menu.interaction.request.options[0]!.value.split(':')[1]}=1`)
      expect(exchanged.state.players[0]!.resources).toMatchObject({ food: 1, grain: 3 - fields })
      let plow = session.resolveChoice(0, 'continue')
      if (fields === 2) {
        expect(plow.interaction).toMatchObject({ promptKey: 'ui.interactionSelectReplacement' })
        const options = sessionOptions(plow)
        const iron = options.find(option => option.sourceCard === 'F020_IronPlow')
        expect(iron).toBeDefined()
        expect(options.some(option => option.labelKey === 'ui.interactionDoNotReplace')).toBe(true)
        plow = session.resolveChoice(0, iron!.value)
      }
      if (plow.interaction.stateId !== 'wait' || plow.interaction.request.kind !== 'farm-select') throw new Error('expected the plow')
      const done = session.commitSelectionChoice(0, { tile: plow.interaction.request.farm.selectableTiles[0] })
      expect(done.state.players[0]!.fields).toHaveLength(fields)
    }
  })

  it('only rechecks replacement candidates captured before the exchange', () => {
    const session = restore(reachWindow('F020_IronPlow', 1))
    session.withCtx(() => requireActiveCardRegistry('late plow replacement').registerListener({
      id: 'test:late-plow', actions: ['plow'], phases: ['computeReplace'],
      handler: ({ player }) => player.resources.food === 0 ? undefined : {
        decline: true, alternativeFlow: { type: 'leaf', actionId: 'gain', params: { wood: 1 } },
      },
    }))
    turnIntoFood(session, { grain: 1 })
    expect(sessionOptions(session.resolveChoice(0, 'continue'))).toMatchObject([
      { sourceCard: 'F020_IronPlow' },
      { labelKey: 'ui.interactionDoNotReplace' },
    ])
  })

  const plowBeside = (
    played: { occupations?: readonly string[]; minors?: readonly string[]; stacks?: Record<string, string[]> }, goods: Record<string, number>,
  ) => {
    const session = winterSession(state => {
      const player = state.players[0]!
      player.occupationPlayed = ['D090_PlowMaker', ...played.occupations ?? []]
      player.minorPlayed = [...played.minors ?? []]
      for (const [card, stack] of Object.entries(played.stacks ?? {})) player.cardStates[card] = { ...player.cardStates[card], stack }
      Object.assign(player.resources, { food: 2, ...goods })
    })
    const offer = session.takeAction(0, 'farmland')
    if (offer.interaction.stateId !== 'wait' || offer.interaction.request.kind !== 'choice') throw new Error('expected the card offer')
    session.resolveChoice(0, offer.interaction.request.options.find(option => option.value !== '__skip__')!.value)
    const response = session.commitSelectionChoice(0, { tile: { row: 0, col: 4 } })
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.fields).toHaveLength(1)
    return { session, response }
  }

  it.each([
    ['the exchange of B080_HardPorcelain', { minors: ['B080_HardPorcelain'] }, { clay: 2 }, 'exchange'],
    ['the anytime action of D124_Emissary', { occupations: ['D124_Emissary'] }, { wood: 1, clay: 1 }, 'D124-emissary'],
    ['reed on top of C115_Sower', { occupations: ['C115_Sower'], stacks: { C115_Sower: ['food', 'reed'] } }, {}, 'C115-sower'],
  ] as const)('leaves a window when %s gives no food, and only undo leads on', (_case, played, goods, prefix) => {
    const { session, response } = plowBeside(played as Parameters<typeof plowBeside>[0], goods)
    const { id } = response.interaction.anytimeActions.find(action => action.id.startsWith(prefix))!
    assertContinueLocked(session)
    let used = session.takeAnytimeAction(0, id)
    for (let step = 0; step < 3 && used.interaction.stateId === 'wait' && used.interaction.promptKey !== 'ui.interactionBeforeAnytime'; step++) {
      if (used.interaction.request.kind !== 'choice') throw new Error(JSON.stringify(used.interaction))
      used = session.resolveChoice(0, used.interaction.request.options[0]!.value)
    }
    expect(used.ok, used.error).toBe(true)
    expect(used.state.players[0]!.resources.food).toBe(0)
    expect(used.state.players[0]!.resources).not.toMatchObject({ ...goods, reed: 0 })
    assertContinueLocked(session)
    const undone = session.undoAction(0)
    expect(undone.interaction.stateId).toBe('idle')
    expect(undone.state.players[0]!.resources).toMatchObject({ food: 2, ...goods })
  })

  it('leaves a window when food takes two exchanges', () => {
    const { session, response } = plowBeside({ occupations: ['H125_Dockworker'] }, { stone: 2 })
    expect(response.interaction.promptKey).toBe('ui.interactionBeforeAnytime')
    for (const gained of ['grain', 'food'] as const) {
      const menu = session.takeAnytimeAction(0, 'exchange')
      if (menu.interaction.stateId !== 'wait' || menu.interaction.request.kind !== 'choice') throw new Error('expected the exchange menu')
      const trade = menu.interaction.request.options.find(option =>
        option.effectPreview?.kind === 'resourceExchange' && (option.effectPreview.resourcesGained?.[gained] ?? 0) > 0)
      expect(session.resolveChoice(0, trade!.value).state.players[0]!.resources[gained]).toBe(1)
    }
    expect(session.resolveChoice(0, 'continue').interaction).toMatchObject({ request: { kind: 'farm-select', farm: { farmType: 'plow' } } })
    expect(session.commitSelectionChoice(0, { tile: { row: 0, col: 3 } }).state.players[0]!.fields).toHaveLength(2)
  })

  it.each([
    ['a sale by D159_ReedSeller', { occupations: ['D159_ReedSeller'] }, { reed: 1 }],
    ['food on top of C115_Sower', { occupations: ['C115_Sower'], stacks: { C115_Sower: ['reed', 'food'] } }, {}],
  ] as const)('leaves a window for %s', (_case, played, goods) => {
    assertContinueLocked(plowBeside(played as Parameters<typeof plowBeside>[0], goods).session)
  })

  it('leaves a window when the anytime action of a card gives food', () => {
    const { session, response } = plowBeside({ occupations: ['CFL036_VegetableSeller'] }, {})
    expect(response.interaction.promptKey).toBe('ui.interactionBeforeAnytime')
    expect(session.takeAnytimeAction(0, 'CFL036_VegetableSeller-borrow').state.players[0]!.resources.food).toBe(2)
    expect(session.resolveChoice(0, 'continue').interaction).toMatchObject({ request: { kind: 'farm-select', farm: { farmType: 'plow' } } })
    expect(session.commitSelectionChoice(0, { tile: { row: 0, col: 3 } }).state.players[0]!.fields).toHaveLength(2)
  })

  it.each([
    ['no goods', NOTHING, undefined], ['only goods to discard', WOOD, undefined], ['grain but no space left', GRAIN, 'full farm'],
    ['a vegetable and a Fireplace but no space left', VEGETABLE, 'full farm'], ['grain but a card that forbids a second field', GRAIN, 'veto'],
  ] as const)('opens no window for a player with %s', (_case, seat, obstacle) => {
    const { response } = plowWithCard('D090_PlowMaker', seat, obstacle)
    expect(response.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
  })
})

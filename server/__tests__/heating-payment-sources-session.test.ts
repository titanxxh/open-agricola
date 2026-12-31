import { describe, expect, it, onTestFinished } from 'vitest'
import type { CardImpl } from '../../shared/cards/registry'
import { getStoredResource } from '../../shared/cards/helpers/card-storage'
import { emptyResources } from '../../shared/contract/state-constants'
import type { CardProvidedPaymentResourceProvider, GameState, PaymentResourceMap, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { rehydrateState, serializeSessionSnapshot } from '../../shared/session/serialization'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { choose } from './_helpers/card-play-lifecycle'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import { createWorkSession, loadTestCardImpls } from './_helpers/session-fixtures'

const PEAT_CELLAR = 'Test_PeatCellar'
const WOOD_SHED = 'Test_WoodShed'
const PEAT = `${PEAT_CELLAR}:fuel` as const
const LOGS = `${WOOD_SHED}:wood` as const
const WOOD_TO_FUEL = { sourceId: '__basic__', exchangeIndex: 2, count: 1 }

const heatingSource = (cardId: string, resource: 'fuel' | 'wood', result: (provider: CardProvidedPaymentResourceProvider) => object): CardImpl => ({
  listeners: [{
    id: `${cardId}-heating`,
    cardIds: [cardId],
    actions: ['heating'],
    phases: ['computeCosts'],
    handler: ({ player }) => result({
      key: `${cardId}:${resource}`,
      sourceCard: cardId,
      available: getStoredResource(player, cardId, resource),
      covers: [{ resource: 'fuel', costAmount: 1, paymentAmount: 1 }],
      consume: { type: 'cardCounter', playerId: player.id, cardId, resource },
    }),
  }],
})
const SOURCES: Record<string, CardImpl> = {
  [PEAT_CELLAR]: heatingSource(PEAT_CELLAR, 'fuel', provider => ({ paymentResourceProviders: [provider] })),
  [WOOD_SHED]: heatingSource(WOOD_SHED, 'wood', provider => ({ paymentResourceProviders: [provider] })),
}

type Setup = { rooms?: number; fuel?: number; peat?: number; logs?: number; cardImpls?: Record<string, CardImpl>
  configure?: (player: PlayerState, state: GameState) => void }

const createSession = ({ rooms = 5, fuel = 1, peat = 2, logs = 3, cardImpls = SOURCES, configure }: Setup = {}) => {
  const session = createWorkSession({
    seed: 91,
    cardImpls,
    options: { enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true },
    configure: state => {
      state.round = 4
      for (const space of state.actionSpaces) space.takenBy = []
      for (const player of state.players) {
        Object.assign(player, { improvements: [], minorPlayed: [], occupationPlayed: [], cardStates: {}, fields: [], pastures: [],
          farmTerrain: [], sickWorkerIds: [], houseType: 'stone', rooms: 2 })
        player.resources = { ...emptyResources, food: 8 }
      }
      const player = state.players[0]!
      Object.assign(player, { rooms, houseType: 'wood', minorPlayed: [PEAT_CELLAR, WOOD_SHED],
        roomTiles: Array.from({ length: rooms }, (_, index) => ({ row: 2 - (index % 3), col: Math.floor(index / 3) })),
        cardStates: { [PEAT_CELLAR]: { counters: { fuel: peat } }, [WOOD_SHED]: { counters: { wood: logs } } } })
      player.resources.fuel = fuel
      configure?.(player, state)
    },
  })
  onTestFinished(() => session.dispose())
  return session
}

const heatingRequest = (response: SessionResponse) => {
  if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'heating') throw new Error('Expected heating')
  return response.interaction.request
}
const openHeating = (session: GameSession) => {
  for (const player of session.state.players) markAllWorkersUsed(session.state, player)
  session.loadState(session.state)
  let response = session.performRoundEnd()
  for (let step = 0; step < 8 && response.interaction.stateId === 'wait' && response.interaction.request.kind !== 'heating'; step++) {
    const { request, playerIndex } = response.interaction
    response = request.kind === 'feed' ? session.resolveChoice(playerIndex, 'confirm', { selections: [] }) : session.resolveChoice(playerIndex, '__skip__')
  }
  return heatingRequest(response)
}
const offered = (request: ReturnType<typeof heatingRequest>) =>
  request.paymentResourceProviders?.map(({ key, available }) => [key, available])
const pay = (session: GameSession, fuelUsed: number, providerPayments?: PaymentResourceMap, selections: object[] = []) =>
  session.resolveChoice(0, 'confirm', { fuelUsed, selections, ...(providerPayments ? { providerPayments } : {}) })
const goods = ({ state }: { state: GameState }) => {
  const player = state.players[0]!
  return [player.resources.fuel, getStoredResource(player, PEAT_CELLAR, 'fuel'), getStoredResource(player, WOOD_SHED, 'wood')]
}
const sick = ({ state }: { state: GameState }) => state.players[0]!.sickWorkerIds ?? []
const heated = ({ state }: { state: GameState }) => state.events.filter(event => event.type === 'harvest.heated')

describe('heating paid from card-provided sources', () => {
  it.each([
    { fuel: 1, peat: 2, logs: 2, left: [0, 0, 1], sickWorkers: 0 },
    { fuel: 0, peat: 2, logs: 3, left: [1, 0, 0], sickWorkers: 0 },
    { fuel: 1, peat: 0, logs: 3, left: [0, 2, 0], sickWorkers: 1 },
    { fuel: 1, peat: 0, logs: 0, left: [0, 2, 3], sickWorkers: 2 },
  ])('takes exactly what the player chose from each source: %o', ({ fuel, peat, logs, left, sickWorkers }) => {
    const session = createSession()
    const request = openHeating(session)
    expect(request).toMatchObject({ required: 5, separateFuel: 0 })
    expect(offered(request)).toEqual([[PEAT, 2], [LOGS, 3]])
    const settled = pay(session, fuel, { [PEAT]: peat, [LOGS]: logs })
    expect(settled.ok, settled.error).toBe(true)
    expect(goods(settled)).toEqual(left)
    expect(sick(settled)).toHaveLength(sickWorkers)
    const card = (cardId: string, resources: object) => ({ from: { kind: 'card', playerId: 'p1', cardId }, resources })
    const paymentSources = [
      ...(fuel ? [{ from: { kind: 'player', playerId: 'p1' }, resources: { fuel } }] : []),
      ...(peat ? [card(PEAT_CELLAR, { fuel: peat })] : []),
      ...(logs ? [card(WOOD_SHED, { wood: logs })] : []),
    ]
    const [event] = heated(settled)
    expect(event).toMatchObject({ required: 5, fuelUsed: fuel + peat + logs, woodToFuel: 0 })
    expect(event).toEqual(peat + logs ? expect.objectContaining({ paymentSources }) : expect.not.objectContaining({ paymentSources: expect.anything() }))
    expect(settled.state.log).toContainEqual(expect.objectContaining(peat + logs
      ? { key: 'log.harvestHeatingWithCardFuel', params: expect.objectContaining({ fuelUsed: fuel + peat + logs, cardFuelUsed: peat + logs }) }
      : { key: 'log.harvestHeatingDetail' }))
  })

  it.each([
    { [PEAT]: 3 }, { [PEAT]: -1 }, { [PEAT]: 0.5 }, { [PEAT]: '1' }, { [PEAT]: null }, { 'Test_Other:fuel': 1 }, { fuel: 1 }, [[1]],
  ])('rejects %o without changing the game', payment => {
    const session = createSession()
    openHeating(session)
    assertRejectedUnchanged(session, () => pay(session, 1, payment as PaymentResourceMap))
    expect(pay(session, 1, { [PEAT]: 2 }).ok).toBe(true)
  })

  it('pays nothing from cards for a client that does not know them', () => {
    const session = createSession()
    openHeating(session)
    const settled = pay(session, 1)
    expect(settled.ok, settled.error).toBe(true)
    expect(goods(settled)).toEqual([0, 2, 3])
    expect(sick(settled)).toHaveLength(2)
  })

  it('never takes more than the house needs, and burns converted wood first', () => {
    const session = createSession({ rooms: 2, fuel: 0, configure: player => { player.resources.wood = 1 } })
    openHeating(session)
    const settled = pay(session, 0, { [PEAT]: 2, [LOGS]: 3 }, [WOOD_TO_FUEL])
    expect(settled.ok, settled.error).toBe(true)
    expect(goods(settled)).toEqual([0, 1, 3])
    expect(settled.state.players[0]!.resources.wood).toBe(0)
    expect(sick(settled)).toEqual([])
    expect(heated(settled)).toEqual([expect.objectContaining({ required: 2, fuelUsed: 2, woodToFuel: 1 })])
  })

  it('leaves the fuel for M032_PeatHut to the supply and offers no source when the house needs none', () => {
    const session = createSession({ rooms: 2, fuel: 0, configure: player => { player.minorPlayed.push('M032_PeatHut') } })
    const request = openHeating(session)
    expect(request).toMatchObject({ required: 3, separateFuel: 1 })
    const settled = pay(session, 0, { [PEAT]: 1, [LOGS]: 3 })
    expect(goods(settled)).toEqual([0, 1, 2])
    expect(sick(settled)).toHaveLength(1)

    const heatedHouse = createSession({ rooms: 2, configure: player => {
      player.houseType = 'stone'
      player.minorPlayed.push('M032_PeatHut')
    } })
    expect(openHeating(heatedHouse)).toMatchObject({ required: 1, separateFuel: 1, paymentResourceProviders: [] })
  })

  it('offers only sources with stock that cover one fuel each, and ignores every other cost change', () => {
    const cover = (resource: 'food' | 'fuel', costAmount: number, paymentAmount: number) => ({ covers: [{ resource, costAmount, paymentAmount }] })
    const session = createSession({ peat: 0, cardImpls: {
      ...SOURCES,
      Test_Kiln: heatingSource('Test_Kiln', 'fuel', provider => ({ paymentResourceProviders: [{ ...provider, ...cover('fuel', 2, 1) }] })),
      Test_Larder: heatingSource('Test_Larder', 'fuel', provider => ({ paymentResourceProviders: [{ ...provider, ...cover('food', 1, 1) }] })),
      Test_Toll: heatingSource('Test_Toll', 'fuel', () => ({ costs: { fuel: 2 }, bonuses: [{ gain: { fuel: 1 }, sources: ['Test_Toll'] }] })),
    }, configure: player => {
      for (const id of ['Test_Kiln', 'Test_Larder', 'Test_Toll']) {
        player.minorPlayed.push(id)
        player.cardStates[id] = { counters: { fuel: 5 } }
      }
    } })
    const request = openHeating(session)
    expect(request.required).toBe(5)
    expect(offered(request)).toEqual([[LOGS, 3]])
  })

  it('offers a source only to the player who has the card', () => {
    const session = createSession({ configure: (player, state) => {
      state.players[1]!.minorPlayed = player.minorPlayed
      state.players[1]!.cardStates = player.cardStates
      Object.assign(player, { minorPlayed: [], cardStates: {} })
    } })
    expect(offered(openHeating(session))).toEqual([])
    assertRejectedUnchanged(session, () => pay(session, 0, { [PEAT]: 1 }))
  })
})

describe('heating with card sources in saved games', () => {
  const saveInsideReaction = () => {
    const session = createSession({ rooms: 2, fuel: 0, configure: player => {
      Object.assign(player.resources, { wood: 1, sheep: 1 })
      player.occupationPlayed = ['B104_SheepWalker']
      player.minorPlayed.push('E053_BoarSpear')
      player.houseAnimals = { '2-0': 'sheep' }
    } })
    const walker = openHeating(session).exchangeCatalog.find(entry => entry.sourceId === 'B104_SheepWalker' && entry.to.boar === 1)!
    const reacting = pay(session, 1, { [PEAT]: 1 }, [WOOD_TO_FUEL, { sourceId: walker.sourceId, exchangeIndex: walker.exchangeIndex, count: 1 }])
    expect(reacting.interaction).toMatchObject({ stateId: 'wait', sourceCard: 'E053_BoarSpear' })
    expect(goods(reacting)).toEqual([1, 2, 3])
    return JSON.stringify(serializeSessionSnapshot(session.state, session))
  }
  const restore = (saved: string) => {
    const session = loadTestCardImpls(new GameSession(rehydrateState(JSON.parse(saved))), SOURCES)
    onTestFinished(() => session.dispose())
    return session
  }

  it.each([true, false])('settles a payment saved inside an exchange reaction once, with its card sources: %s', keepsSources => {
    const saved = saveInsideReaction()
    const sources = `"providerPayments":{"${PEAT}":1},`
    expect(saved).toContain(sources)
    const session = restore(keepsSources ? saved : saved.replace(sources, ''))
    const placing = choose(session, session.getState(), '__skip__')
    if (placing.interaction.stateId !== 'wait' || placing.interaction.request.kind !== 'animal-reorg') throw new Error('Expected the boar')
    const settled = session.resolveChoice(0, 'confirm', { zones: placing.interaction.request.zones })
    expect(settled.ok, settled.error).toBe(true)
    expect(goods(settled)).toEqual([0, keepsSources ? 1 : 2, 3])
    expect(sick(settled)).toHaveLength(keepsSources ? 0 : 1)
    expect(heated(settled)).toHaveLength(1)
  })
})

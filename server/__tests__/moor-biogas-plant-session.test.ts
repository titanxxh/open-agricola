import { afterEach, describe, expect, it } from 'vitest'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { takeMajorImprovementFromSupply } from '../../shared/cards/major/supply'
import { emptyResources } from '../../shared/contract/state-constants'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { rehydrateState, serializeSessionSnapshot } from '../../shared/session/serialization'
import { createInitialState } from '../../shared/session/state-bootstrap'
import { bonusScore, choose, playImprovement, restoreSession } from './_helpers/card-play-lifecycle'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import { createWorkSession } from './_helpers/session-fixtures'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const CARD = 'Major_Moor_BiogasPlant'
const EXCHANGE = `${CARD}-exchange`
const CARD_FUEL = `${CARD}:fuel`
const WOOD_TO_FUEL = { sourceId: '__basic__', exchangeIndex: 2, count: 1 }
const sessions: GameSession[] = []
const track = (session: GameSession) => { sessions.push(session); return session }
afterEach(() => { for (const session of sessions.splice(0)) session.dispose() })

type Setup = { irrigation?: boolean; rooms?: number; fuelOnCard?: number; round?: number; owner?: number; playerCount?: number
  configure?: (player: PlayerState, state: GameState) => void }

const createSession = ({ irrigation = false, rooms = 3, fuelOnCard = 0, round = 4, owner = 0, playerCount = 2, configure }: Setup = {}) =>
  track(createWorkSession({
    seed: 77,
    options: { playerCount, enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true, enableIrrigation: irrigation },
    configure: state => {
      state.round = round
      for (const space of state.actionSpaces) space.takenBy = []
      for (const player of state.players) {
        Object.assign(player, { improvements: [], minorPlayed: [], occupationPlayed: [], cardStates: {}, fields: [], pastures: [],
          farmTerrain: [], sickWorkerIds: [], rooms, houseType: 'wood',
          roomTiles: Array.from({ length: rooms }, (_, col) => ({ row: 2, col })) })
        player.resources = { ...emptyResources, food: 8, fuel: 0 }
      }
      for (const player of state.players) if (player !== state.players[owner]) player.houseType = 'stone'
      const player = state.players[owner]!
      player.improvements = [CARD]
      player.cardStates = { [CARD]: { counters: { fuel: fuelOnCard } } }
      configure?.(player, state)
      for (const { improvements } of state.players) for (const id of improvements) takeMajorImprovementFromSupply(state, id)
    },
  }))

const inSupply = ({ state }: { state: GameState }) =>
  [state.availableMajorImprovements, state.majorImprovementSupply!.flatMap(({ cardIds }) => cardIds)].map(ids => ids.filter(id => id === CARD).length)
const cardFuel = (response: SessionResponse, player = 0) => response.state.players[player]!.cardStates[CARD]?.counters?.fuel ?? 0
const sick = (response: SessionResponse, player = 0) => response.state.players[player]!.sickWorkerIds ?? []
const heatedEvents = (response: SessionResponse) => response.state.events.filter(event => event.type === 'harvest.heated')
const heatingRequest = (response: SessionResponse) => {
  if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'heating') throw new Error('Expected heating')
  return response.interaction.request
}

const continueUntil = (session: GameSession, response: SessionResponse, stop: (response: SessionResponse) => boolean) => {
  for (let step = 0; step < 20 && !stop(response); step++) {
    if (response.interaction.stateId !== 'wait') throw new Error('The harvest ended early')
    const { request, playerIndex } = response.interaction
    const skips = request.kind === 'choice' && request.options.some(option => option.value === '__skip__')
    response = request.kind === 'feed' ? session.resolveChoice(playerIndex, 'confirm', { selections: [] })
      : request.kind === 'heating' ? session.resolveChoice(playerIndex, 'confirm', { fuelUsed: request.required, selections: [] })
        : session.resolveChoice(playerIndex, skips ? '__skip__' : 'confirm')
    expect(response.ok, response.error).toBe(true)
  }
  expect(stop(response)).toBe(true)
  return response
}
const isHeating = (response: SessionResponse) =>
  response.interaction.stateId === 'wait' && response.interaction.request.kind === 'heating'
const endRound = (session: GameSession, stop: (response: SessionResponse) => boolean = isHeating) => {
  for (const player of session.state.players) markAllWorkersUsed(session.state, player)
  session.loadState(session.state)
  return continueUntil(session, session.performRoundEnd(), stop)
}

const offeredFuel = (response: SessionResponse) => heatingRequest(response).paymentResourceProviders?.map(({ key, available }) => [key, available])
const pay = (session: GameSession, { fuelUsed = 0, fromCard = 0, selections = [] }: { fuelUsed?: number; fromCard?: number; selections?: object[] }) =>
  session.resolveChoice(0, 'confirm', { fuelUsed, selections, ...(fromCard ? { providerPayments: { [CARD_FUEL]: fromCard } } : {}) })

describe.each([false, true])(`${CARD} with Irrigation %s`, irrigation => {
  it('is built from its own supply stack for 2 stone and 1 grain', () => {
    const session = createSession({ irrigation, configure: player => {
      player.improvements = []
      player.cardStates = {}
      Object.assign(player.resources, { stone: 2, grain: 1 })
    } })
    expect(session.state.majorImprovementSupply?.filter(stack => stack.cardIds.includes(CARD))).toEqual([
      expect.objectContaining({ visibleId: CARD, cardIds: [CARD] }),
    ])
    const built = choose(session, session.takeAction(0, 'major-improvement'), CARD)
    expect(built.state.players[0]!.improvements).toContain(CARD)
    expect(built.state.players[0]!.resources).toMatchObject({ stone: 0, grain: 0 })
    expect(built.state.availableMajorImprovements).not.toContain(CARD)
  })

  it('turns grain into fuel on the card one grain at a time and undoes it', () => {
    const session = createSession({ irrigation, configure: player => { player.resources.grain = 2 } })
    expect(session.getState().interaction.anytimeActions.find(action => action.id === EXCHANGE)?.descriptionPreview).toMatchObject({
      kind: 'action', effectPreview: { kind: 'resourceExchange', resourcesPaid: { grain: 1 }, resourcesGained: { fuel: 2 } },
    })
    const first = session.takeAnytimeAction(0, EXCHANGE)
    expect(first.ok, first.error).toBe(true)
    expect(first.state.players[0]!.resources).toMatchObject({ grain: 1, fuel: 0 })
    expect(cardFuel(first)).toBe(2)
    expect(first.state.events.filter(({ type }) => type.startsWith('resource.'))).toEqual([
      expect.objectContaining({ type: 'resource.exchanged', exchangeSource: CARD, paid: { grain: 1 }, gained: { fuel: 2 } }),
      expect.objectContaining({ type: 'resource.moved', resources: { fuel: 2 },
        from: { kind: 'player', playerId: 'p1' }, to: { kind: 'card', playerId: 'p1', cardId: CARD } }),
    ])
    const second = session.takeAnytimeAction(0, EXCHANGE)
    expect(second.ok, second.error).toBe(true)
    expect(cardFuel(second)).toBe(4)
    expect(second.state.players[0]).toMatchObject({ resources: { grain: 0, fuel: 0 }, stats: { resourcesConverted: { grain: 2 } } })
    expect(second.interaction.anytimeActions.some(action => action.id === EXCHANGE)).toBe(false)
    assertRejectedUnchanged(session, () => session.takeAnytimeAction(0, EXCHANGE))
    const undone = session.undoStep()
    expect(undone.ok, undone.error).toBe(true)
    expect(undone.state.players[0]!.resources.grain).toBe(1)
    expect(cardFuel(undone)).toBe(2)
  })

  it('heats the house with fuel from the supply and from the card', () => {
    const session = createSession({ irrigation, fuelOnCard: 5, configure: player => { player.resources.fuel = 1 } })
    const pending = endRound(session)
    expect(heatingRequest(pending)).toMatchObject({ required: 3 })
    expect(offeredFuel(pending)).toEqual([[CARD_FUEL, 5]])
    const heated = pay(session, { fuelUsed: 1, fromCard: 2 })
    expect(heated.ok, heated.error).toBe(true)
    expect(heated.state.players[0]!.resources.fuel).toBe(0)
    expect(cardFuel(heated)).toBe(3)
    expect(sick(heated)).toEqual([])
    expect(heatedEvents(heated)).toEqual([
      expect.objectContaining({ required: 3, fuelUsed: 3, woodToFuel: 0, sickWorkerIds: [], paymentSources: [
        { from: { kind: 'player', playerId: 'p1' }, resources: { fuel: 1 } },
        { from: { kind: 'card', playerId: 'p1', cardId: CARD }, resources: { fuel: 2 } },
      ] }),
    ])
    expect(heated.state.log).toContainEqual(expect.objectContaining({
      key: 'log.harvestHeatingWithCardFuel', params: expect.objectContaining({ required: 3, fuelUsed: 3, cardFuelUsed: 2 }),
    }))
  })
})

describe(`${CARD} leaving play`, () => {
  const returnForWell = (session: GameSession) => {
    const paying = choose(session, session.takeAction(0, 'major-improvement'), 'Major_Well')
    if (paying.interaction.stateId !== 'wait' || paying.interaction.request.kind !== 'choice') throw new Error('Expected the payment')
    const returning = paying.interaction.request.options.find(({ effectPreview }) =>
      effectPreview?.kind === 'payment' && effectPreview.cardUsed === CARD)!
    return choose(session, paying, returning.value)
  }
  const removeWithStatue = (session: GameSession) => {
    const removing = playImprovement(session, 'H036_MadonnaStatue', 'meeting-place')
    return choose(session, choose(session, removing, CARD), 'G055_Aquavit')
  }

  it.each([
    ['G027_Negotiation', returnForWell],
    ['H036_MadonnaStatue', removeWithStatue],
  ] as const)('goes back to the supply without its fuel through %s and is empty when it is bought again', (other, leave) => {
    const session = createSession({ round: 11, fuelOnCard: 5, configure: player => {
      Object.assign(player.resources, { wood: 1, stone: 3, grain: 1 })
      player.minorPlayed = ['E027_PiggyBank', 'G055_Aquavit']
      if (other === 'G027_Negotiation') player.minorPlayed.push(other)
      else player.minorHand = [other]
      player.cardStates.E027_PiggyBank = { counters: { food: 6 } }
    } })
    expect(bonusScore(session.getState(), CARD)).toBe(2)
    expect(inSupply(session)).toEqual([0, 0])
    const left = leave(session)
    expect(left.state.players[0]!.improvements).not.toContain(CARD)
    expect(inSupply(left)).toEqual([1, 1])
    expect([cardFuel(left), bonusScore(left, CARD)]).toEqual([0, 0])
    expect(left.interaction.anytimeActions.some(action => action.id === EXCHANGE)).toBe(false)

    const bought = choose(session, session.takeAnytimeAction(0, 'E27-piggy-bank-anytime'), CARD)
    expect(bought.state.players[0]!.improvements).toContain(CARD)
    expect(inSupply(bought)).toEqual([0, 0])
    expect([cardFuel(bought), bonusScore(bought, CARD)]).toEqual([0, 0])
    expect(cardFuel(session.takeAnytimeAction(0, EXCHANGE))).toBe(2)
  })
})

describe(`${CARD} heating choices`, () => {
  it('lets the player keep the fuel on the card and accept sick people', () => {
    const session = createSession({ fuelOnCard: 3 })
    endRound(session)
    const heated = pay(session, {})
    expect(heated.ok, heated.error).toBe(true)
    expect(cardFuel(heated)).toBe(3)
    expect(sick(heated)).toHaveLength(2)
    expect(heatedEvents(heated)).toEqual([expect.not.objectContaining({ paymentSources: expect.anything() })])
    expect(heated.state.log).toContainEqual(expect.objectContaining({ key: 'log.harvestHeatingDetail' }))
  })

  it('offers no card fuel when the card is empty, and none to the other player', () => {
    const empty = createSession()
    expect(offeredFuel(endRound(empty))).toEqual([])
    assertRejectedUnchanged(empty, () => pay(empty, { fromCard: 1 }))

    const opponent = createSession({ owner: 1, fuelOnCard: 5, configure: (_player, state) => {
      state.players[0]!.houseType = 'wood'
      state.players[1]!.houseType = 'stone'
    } })
    expect(offeredFuel(endRound(opponent))).toEqual([])
    assertRejectedUnchanged(opponent, () => pay(opponent, { fromCard: 1 }))
  })

  it('limits the card fuel to what the house needs after other cards', () => {
    const tiled = createSession({ rooms: 4, fuelOnCard: 5, configure: player => { player.improvements.push('Major_Moor_TiledOven') } })
    expect(heatingRequest(endRound(tiled))).toMatchObject({ required: 1 })
    const heated = pay(tiled, { fromCard: 3 })
    expect(sick(heated)).toEqual([])
    expect(cardFuel(heated)).toBe(4)
  })

  it('does not heat the Peat Hut with the card', () => {
    const session = createSession({ rooms: 2, fuelOnCard: 5, configure: player => { player.minorPlayed = ['M032_PeatHut'] } })
    expect(heatingRequest(endRound(session))).toMatchObject({ required: 3, separateFuel: 1 })
    const heated = pay(session, { fromCard: 3 })
    expect(sick(heated)).toHaveLength(1)
    expect(cardFuel(heated)).toBe(3)
  })

  it('combines with the Firewood discount for burnt wood', () => {
    const session = createSession({ fuelOnCard: 5, configure: player => {
      player.minorPlayed = ['M082_Firewood']
      player.resources.wood = 1
    } })
    expect(heatingRequest(endRound(session))).toMatchObject({ required: 3, requiredWithWoodConversion: 2 })
    const heated = pay(session, { fuelUsed: 1, fromCard: 1, selections: [WOOD_TO_FUEL] })
    expect(heated.ok, heated.error).toBe(true)
    expect(heated.state.players[0]!.resources).toMatchObject({ wood: 0, fuel: 0 })
    expect(cardFuel(heated)).toBe(4)
    expect(sick(heated)).toEqual([])
    expect(heatedEvents(heated)).toEqual([expect.objectContaining({ required: 2, fuelUsed: 2, woodToFuel: 1 })])
  })

  it.each([
    ['M082_Firewood', 3, { fuelUsed: 1, fromCard: 2 }, 1, 2],
    ['no other card', 3, { fuelUsed: 0, fromCard: 3 }, 2, 3],
    ['M082_Firewood', 1, { fuelUsed: 0, fromCard: 1 }, 0, 0],
  ] as const)('burns the converted wood first and never overpays from the card: %s, %i rooms', (other, rooms, payment, takenFromCard, required) => {
    const session = createSession({ rooms, fuelOnCard: 5, configure: player => {
      player.minorPlayed = other === 'no other card' ? [] : [other]
      player.resources.wood = 1
    } })
    endRound(session)
    const heated = pay(session, { ...payment, selections: [WOOD_TO_FUEL] })
    expect(heated.ok, heated.error).toBe(true)
    expect(heated.state.players[0]!.resources).toMatchObject({ wood: 0, fuel: 0 })
    expect(cardFuel(heated)).toBe(5 - takenFromCard)
    expect(sick(heated)).toEqual([])
    expect(heatedEvents(heated)).toEqual([expect.objectContaining({ required, fuelUsed: takenFromCard + 1, woodToFuel: 1 })])
  })

  it('returns the fuel to the card when the heating is undone', () => {
    const session = createSession({ rooms: 2, fuelOnCard: 3, configure: player => {
      player.resources.sheep = 2
      player.pastures = [{ id: 'sheep', tiles: [{ row: 0, col: 1 }], animalType: 'sheep', animalCount: 2 }]
    } })
    endRound(session)
    const heated = pay(session, { fromCard: 2 })
    expect(heated.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0, request: { kind: 'animal-reorg' } })
    expect(cardFuel(heated)).toBe(1)
    const undone = session.undoStep()
    expect(undone.ok, undone.error).toBe(true)
    expect(offeredFuel(undone)).toEqual([[CARD_FUEL, 3]])
    expect(cardFuel(undone)).toBe(3)
    expect(heatedEvents(undone)).toEqual([])
    expect(sick(pay(session, { fromCard: 1 }))).toHaveLength(1)
  })
})

describe(`${CARD} timing`, () => {
  it('opens a window after the field phase in which grain still becomes fuel for this heating', () => {
    const session = createSession({ rooms: 2, configure: player => {
      player.fields = [{ row: 0, col: 1, stacks: [{ kind: 'grain', remaining: 1 }] }]
    } })
    const opened = endRound(session, response => response.interaction.anytimeActions.some(action => action.id === EXCHANGE))
    expect(opened.state.players[0]!.resources.grain).toBe(1)
    const exchanged = session.takeAnytimeAction(0, EXCHANGE)
    expect(exchanged.ok, exchanged.error).toBe(true)
    expect(offeredFuel(continueUntil(session, exchanged, isHeating))).toEqual([[CARD_FUEL, 2]])
    expect(sick(pay(session, { fromCard: 2 }))).toEqual([])
  })

  it('still offers the exchange before the final scoring', () => {
    const session = createSession({ round: 14, rooms: 2, fuelOnCard: 1, configure: player => {
      Object.assign(player.resources, { grain: 1, fuel: 2 })
    } })
    const offered = endRound(session, response => response.interaction.stateId === 'wait' && response.interaction.request.kind === 'choice'
      && response.interaction.request.options.some(option => option.sourceCard === CARD))
    if (offered.interaction.stateId !== 'wait' || offered.interaction.request.kind !== 'choice') throw new Error('Expected the exchange')
    const exchange = offered.interaction.request.options.find(option => option.sourceCard === CARD)!
    expect(bonusScore(offered, CARD)).toBe(0)
    const scored = choose(session, offered, exchange.value)
    expect(scored.interaction.stateId).toBe('gameover')
    expect(cardFuel(scored)).toBe(3)
    expect(bonusScore(scored, CARD)).toBe(1)
  })

  it.each([[0, 0], [2, 0], [3, 1], [4, 1], [5, 2], [6, 2], [7, 3], [9, 3]])(
    'scores %i fuel on the card as %i bonus points', (fuel, points) => {
      const session = createSession({ fuelOnCard: fuel })
      const response = session.getState()
      expect(bonusScore(response, CARD)).toBe(points)
    })
})

describe(`${CARD} while heating is open`, () => {
  const anytimeIds = (response: SessionResponse) => response.interaction.anytimeActions.map(({ id }) => id)

  it.each([
    ['H141_HarvestHelper', (_player: PlayerState, state: GameState) => {
      state.players[1]!.fields = [{ row: 0, col: 1, stacks: [{ kind: 'grain', remaining: 3 }] }]
    }],
    ['E142_Smuggler', (player: PlayerState) => { player.resources.wood = 1 }],
  ] as const)('still turns grain into fuel that %s brought while feeding', (helper, configure) => {
    const session = createSession({ rooms: 2, configure: (player, state) => {
      player.occupationPlayed = [helper]
      configure(player, state)
    } })
    const offered = endRound(session, response => response.interaction.stateId === 'wait' && response.interaction.sourceCard === helper)
    if (offered.interaction.stateId !== 'wait') throw new Error('Expected the card')
    const { value } = offered.interaction.request.options!.find(option => option.value !== '__skip__')!
    const opened = continueUntil(session, choose(session, offered, value), isHeating)
    expect(offeredFuel(opened)).toEqual([])
    expect(opened.state.players[0]!.resources).toMatchObject({ grain: 1, fuel: 0 })
    expect(anytimeIds(opened)).toContain(EXCHANGE)

    const restored = track(restoreSession(session))
    const filled = restored.takeAnytimeAction(0, EXCHANGE)
    expect(filled.ok, filled.error).toBe(true)
    expect(offeredFuel(filled)).toEqual([[CARD_FUEL, 2]])
    expect(anytimeIds(filled)).not.toContain(EXCHANGE)

    const undone = restored.undoStep()
    expect(undone.ok, undone.error).toBe(true)
    expect(offeredFuel(undone)).toEqual([])
    expect([cardFuel(undone), undone.state.players[0]!.resources.grain]).toEqual([0, 1])

    expect(restored.takeAnytimeAction(0, EXCHANGE).ok).toBe(true)
    const heated = pay(track(restoreSession(restored)), { fromCard: 2 })
    expect(heated.ok, heated.error).toBe(true)
    expect([cardFuel(heated), sick(heated)]).toEqual([0, []])
  })

  it.each([false, true])('stores the fuel before reactions that wait for an order can spend it, restored: %s', restores => {
    let session = createSession({ playerCount: 4, rooms: 2, round: 7, configure: player => {
      player.preferences = { ...player.preferences, autoResolveIndependentReactions: false }
      player.minorPlayed = ['H056_MinimumWage', 'M081_PeatBoat']
      player.occupationPlayed = ['G162_WholesaleAgent', 'D159_ReedSeller']
      player.cardStates.G162_WholesaleAgent = { counters: { wood: 2, clay: 2, stone: 2, reed: 2 } }
      Object.assign(player.resources, { food: 4, fuel: 3, wood: 7, grain: 1, reed: 1 })
    } })
    const run = (command: () => SessionResponse) => {
      if (restores) session = track(restoreSession(session))
      const response = command()
      expect(response.ok, response.error).toBe(true)
      return response
    }
    const sources = (response: SessionResponse) =>
      response.interaction.stateId === 'wait' ? response.interaction.request.options?.map(({ sourceCard }) => sourceCard) : []
    const pending = expect.arrayContaining(['G162_WholesaleAgent', 'H056_MinimumWage'])

    endRound(session)
    run(() => session.takeAnytimeAction(0, 'exchange'))
    expect(sources(run(() => session.resolveChoice(0, 'bulk:0=1')))).toEqual(pending)
    const filled = run(() => session.takeAnytimeAction(0, EXCHANGE))
    expect(sources(filled)).toEqual(pending)
    expect([cardFuel(filled), filled.state.players[0]!.resources.fuel]).toEqual([2, 0])
    expect(anytimeIds(filled)).toEqual(['discard-goods', 'D159-reed-seller-anytime'])

    let response = run(() => session.takeAnytimeAction(0, 'D159-reed-seller-anytime'))
    for (let step = 0; step < 12 && !isHeating(response); step++) {
      if (response.interaction.stateId !== 'wait') throw new Error('The harvest ended early')
      const { playerIndex, request } = response.interaction
      const values = request.options?.filter(({ disabled }) => !disabled).map(({ value }) => value) ?? []
      response = run(() => session.resolveChoice(playerIndex, values.includes('decline') ? 'decline' : values[0] ?? 'confirm'))
    }
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 11, food: 3, grain: 0, fuel: 0 })
    expect(offeredFuel(response)).toEqual([[CARD_FUEL, 2]])
    expect(sick(pay(session, { fromCard: 2 }))).toEqual([])
  })

  it('offers its exchange next to the other anytime actions, but not to the other player', () => {
    const session = createSession({ rooms: 2, configure: (player, state) => {
      player.resources.grain = 1
      state.players[1]!.houseType = 'wood'
      state.players[1]!.resources.grain = 1
    } })
    expect(anytimeIds(endRound(session))).toEqual(['exchange', 'discard-goods', EXCHANGE])
    const next = pay(session, {})
    expect(next.interaction).toMatchObject({ stateId: 'wait', playerIndex: 1, request: { kind: 'heating', required: 2 } })
    expect(anytimeIds(next)).toEqual(['exchange', 'discard-goods'])
    assertRejectedUnchanged(session, () => session.takeAnytimeAction(1, EXCHANGE))
  })
})

describe(`${CARD} beside cards that react to traded animals`, () => {
  const tradeSheepForBoar = (reactions: string[], playerCount: number, whileHeating: boolean) => {
    const session = createSession({ playerCount, rooms: 2, round: 7, configure: player => {
      for (const id of reactions) (id === 'E053_BoarSpear' ? player.minorPlayed : player.occupationPlayed).push(id)
      player.occupationPlayed.push('B104_SheepWalker')
      player.houseAnimals = { '2-0': 'sheep' }
      Object.assign(player.resources, { food: 4, fuel: 2, sheep: 1 })
    } })
    if (whileHeating) {
      endRound(session)
      return { session, response: pay(session, { fuelUsed: 2, selections: [{ sourceId: 'B104_SheepWalker', exchangeIndex: 0, count: 1 }] }) }
    }
    expect(session.takeAnytimeAction(0, 'exchange').ok).toBe(true)
    return { session, response: session.resolveChoice(0, 'trade:0:1') }
  }

  it.each([
    ['E053_BoarSpear', 2, false], ['E053_BoarSpear', 2, true], ['CWM032_Hunter', 4, false], ['CWM032_Hunter', 4, true],
  ] as const)('asks once whether to use %s with %i players, while heating: %s', (reaction, playerCount, whileHeating) => {
    const { session, response } = tradeSheepForBoar([reaction], playerCount, whileHeating)
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ sheep: 0, boar: 1 })
    expect(response.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0, promptKey: 'ui.interactionOptionalAction', sourceCard: reaction })
    const recipes = resolveNonSkipChoice(session, response)
    expect(recipes.interaction).toMatchObject({ promptKey: 'ui.interactionExchangeChoice' })
    const cooked = resolveNonSkipChoice(session, recipes)
    expect(cooked.ok, cooked.error).toBe(true)
    expect(cooked.state.players[0]!.resources.boar).toBe(0)
  })

  it('still asks for the order when both cards can use the boar', () => {
    const { response } = tradeSheepForBoar(['E053_BoarSpear', 'CWM032_Hunter'], 4, false)
    expect(response.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0, request: { kind: 'select-trigger', options: [
      { value: 'CWM032_Hunter' }, { value: 'E053_BoarSpear' }, { value: '__pass__' },
    ] } })
  })
})

describe(`${CARD} in saved games`, () => {
  it.each([[2, false], [2, true], [6, false], [6, true]])(
    'stays out of a game for %i players without Farmers of the Moor, with Irrigation %s', (playerCount, enableIrrigation) => {
      const state = createInitialState(42, { playerCount, enableIrrigation })
      expect(state.availableMajorImprovements).toContain('Major_Well')
      expect(JSON.stringify([state.availableMajorImprovements, state.majorImprovementSupply])).not.toContain(CARD)
    })

  it('leaves a retained Moor game without the card as it was', () => {
    const session = createSession({ configure: (player, state) => {
      player.improvements = []
      player.cardStates = {}
      state.majorImprovementSupply = state.majorImprovementSupply!.filter(stack => !stack.cardIds.includes(CARD))
      state.availableMajorImprovements = state.availableMajorImprovements.filter(id => id !== CARD)
    } })
    const saved = JSON.parse(JSON.stringify(session.withCtx(() => serializeSessionSnapshot(session.state, session))))
    const restored = track(new GameSession(rehydrateState(saved)))
    expect(restored.state.majorImprovementSupply).toHaveLength(12)
    expect(restored.state.availableMajorImprovements).not.toContain(CARD)
  })
})

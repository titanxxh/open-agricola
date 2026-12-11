import { afterEach, describe, expect, it } from 'vitest'
import '../../shared/cards/register-all'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { createWorkSession } from './_helpers/session-fixtures'
import { captureStateWithHistory } from '../../shared/session/history-streams'
import type { CardImpl } from '../../shared/cards/registry'
import type { CustomCardData } from '../../shared/cards/session-card-context'
import { BASE_ANIMAL_KEYS } from '../../shared/contract/animals'
import type { GameState } from '../../shared/contract/types'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))
type Animal = 'sheep' | 'boar' | 'cattle'

function setup(animal: Animal = 'sheep', round = 4, onlyCooking = false, customCards: CustomCardData[] = [], outsideBreedCard?: 'C084_PerennialRye' | 'D167_PureBreeder', cardImpls?: Record<string, CardImpl>, configure?: (state: GameState) => void) {
  const session = createWorkSession({ seed: 115818, customCards, cardImpls, options: { playerCount: outsideBreedCard === 'D167_PureBreeder' ? 4 : 2 }, configure(state) {
    state.round = round
    for (const player of state.players) {
      player.minorHand = ['__test_placeholder__']
      player.occupationHand = ['__test_placeholder__']
      player.resources.food = 100
    }
    const owner = state.players[0]!
    owner.improvements = ['Major_Fireplace1']
    owner.occupationPlayed = onlyCooking ? [] : ['B104_SheepWalker']
    owner.minorPlayed = customCards.map(card => card.cardJson.id)
    if (outsideBreedCard === 'C084_PerennialRye') {
      owner.minorPlayed.push(outsideBreedCard)
      owner.occupationPlayed = ['A116_WoodCutter', 'A125_Priest']
      owner.resources.grain = 1
    } else if (outsideBreedCard) owner.occupationPlayed = [outsideBreedCard]
    owner.resources[animal] = 2
    owner.resources.vegetable = onlyCooking ? 0 : 1
    owner.pastures = [{ id: 'parents', tiles: [{ row: 0, col: 1 }], animalType: animal, animalCount: 2 }]
    owner.stableTiles = [{ row: 0, col: 1 }]
    owner.fenceSegments = ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2'].map(edge => ({
      edge, type: 'fence', source: { kind: 'own', ownerPlayerId: owner.id },
    }))
    state.availableMajorImprovements = state.availableMajorImprovements.filter(id => id !== 'Major_Fireplace1')
    state.actionSpaces.find(space => space.id === 'sheep-market')!.resources.sheep = 1
    configure?.(state)
  } })
  sessions.push(session)
  return session
}

function ok(response: SessionResponse) {
  expect(response.ok, response.error).toBe(true)
  return response
}

function advance(session: GameSession, stop: 'animal-reorg' | 'feed' | 'finished' = 'animal-reorg') {
  let response = session.getState()
  for (let n = 0; n < 50; n++) {
    const interaction = response.interaction
    if (response.state.gameOver || (stop === 'finished' && response.state.roundPhase === 'work' && response.state.round > 4)) return response
    if (interaction.stateId === 'idle') {
      const available = session.getActionAvailability(response.state.currentPlayerIndex)
      const action = ['forest', 'reed-bank', 'clay-pit', 'day-laborer', 'fishing', 'copse', 'hollow-4', 'resource-market', 'grain-seeds'].find(id => available[id])
      if (!action) throw new Error('No legal base action')
      response = ok(session.takeAction(response.state.currentPlayerIndex, action))
    } else if (interaction.stateId === 'wait') {
      if (interaction.request.kind === stop) return response
      if (interaction.request.kind === 'feed') response = ok(session.resolveChoice(interaction.playerIndex, 'confirm', { selections: [] }))
      else if (interaction.request.kind === 'choice') {
        const cardGain = interaction.request.options.find(option => option.sourceCard === 'D167_PureBreeder' && option.value !== '__skip__')
        response = ok(session.resolveChoice(interaction.playerIndex, cardGain?.value ?? '__skip__'))
      }
      else if (interaction.request.kind === 'confirm-next-player' || interaction.request.kind === 'confirm-player-switch') response = ok(session.resolveChoice(interaction.playerIndex, 'confirm'))
      else throw new Error(`Unexpected request ${interaction.request.kind}`)
    } else throw new Error(`Unexpected interaction ${interaction.stateId}`)
  }
  throw new Error('Harvest did not progress')
}

function cookingOptions(response: SessionResponse) {
  return sessionOptions(response).filter(option => option.effectPreview?.kind === 'resourceExchange'
    && (option.effectPreview.resourcesGained?.food ?? 0) > 0
    && BASE_ANIMAL_KEYS.some(animal => (option.effectPreview?.kind === 'resourceExchange' && (option.effectPreview.resourcesPaid?.[animal] ?? 0) > 0)))
}

function sessionOptions(response: SessionResponse) {
  const interaction = response.interaction
  return interaction.stateId === 'wait' && interaction.request.kind === 'choice' ? interaction.request.options : []
}

function snapshot(response: SessionResponse): SessionResponse {
  return { ...response, state: captureStateWithHistory(response.state), interaction: structuredClone(response.interaction) }
}

describe('ordinary harvest breeding forbids animal cooking', () => {
  it.each(['sheep', 'boar', 'cattle'] as const)('offers no %s cooking, preserves crop cooking and completes placement', animal => {
    const session = setup(animal)
    const pending = advance(session)
    expect(pending.state.roundPhase).toBe('breeding')
    if (pending.interaction.stateId !== 'wait' || pending.interaction.request.kind !== 'animal-reorg') throw new Error('Expected breeding placement')
    expect(pending.interaction.request.reserveCooking).toBeUndefined()
    expect(pending.state.players[0]!.resources[animal]).toBe(3)
    expect(pending.state.players[0]!.pastures[0]!.animalCount).toBe(2)
    const host = session.peekEnginePendingEnvelope()?.hostNodeId
    const opened = ok(session.takeAnytimeAction(0, 'exchange'))
    expect(cookingOptions(opened)).toEqual([])
    expect(sessionOptions(opened)).toContainEqual(expect.objectContaining({ effectPreview: expect.objectContaining({ resourcesPaid: { vegetable: 1 }, resourcesGained: { food: 2 } }) }))
    const cancelled = ok(session.resolveChoice(0, 'cancel'))
    expect(cancelled.interaction).toEqual(pending.interaction)
    expect(session.peekEnginePendingEnvelope()?.hostNodeId).toBe(host)
    const placed = ok(session.resolveChoice(0, 'confirm', { zones: [{ id: 'parents', zoneType: 'pasture', animalType: animal, animalCount: 3 }] }))
    expect(placed.state.players[0]!.pastures[0]!.animalCount).toBe(3)
    expect(advance(session, 'finished').state.round).toBe(5)
  })

  it.each(['trade:999999:1', 'bulk:999999=1', 'bulk:3=1,999999=3'])('rejects unknown recipe %s atomically during breeding and accepts a legal nonfood trade', choice => {
    const session = setup()
    advance(session)
    const opened = snapshot(ok(session.takeAnytimeAction(0, 'exchange')))
    expect(cookingOptions(opened)).toEqual([])
    const stone = sessionOptions(opened).find(option => option.effectPreview?.kind === 'resourceExchange' && (option.effectPreview.resourcesGained?.stone ?? 0) > 0)
    expect(stone, JSON.stringify(sessionOptions(opened))).toBeDefined()
    const rejected = session.resolveChoice(0, choice)
    expect(rejected.ok).toBe(false)
    expect(captureStateWithHistory(rejected.state)).toEqual(opened.state)
    expect(rejected.interaction).toEqual(opened.interaction)
    expect(rejected.state.log).toEqual(opened.state.log)
    expect(rejected.state.players[0]!.resources.sheep).toBe(3)
    const traded = ok(session.resolveChoice(0, `bulk:${stone!.value.split(':')[1]}=1`))
    expect(traded.state.players[0]!.resources).toMatchObject({ sheep: 2, stone: 1 })
    expect(traded.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'animal-reorg' } })
    ok(session.resolveChoice(0, 'confirm', { zones: [{ id: 'parents', zoneType: 'pasture', animalType: 'sheep', animalCount: 2 }] }))
    expect(advance(session, 'finished').state.round).toBe(5)
  })

  it('rejects exchange admission when cooking is the only available recipe', () => {
    const session = setup('sheep', 4, true)
    advance(session)
    const before = snapshot(session.getState())
    expect(before.interaction.anytimeActions.some(action => action.id === 'exchange')).toBe(false)
    const rejected = session.takeAnytimeAction(0, 'exchange')
    expect(rejected.ok).toBe(false)
    expect(captureStateWithHistory(rejected.state)).toEqual(before.state)
    expect(rejected.interaction).toEqual(before.interaction)
  })

  it('still permits cooking parents during feeding before ordinary breeding', () => {
    const session = setup()
    const feeding = advance(session, 'feed')
    expect(feeding.state.roundPhase).toBe('feeding')
    if (feeding.interaction.stateId !== 'wait' || feeding.interaction.request.kind !== 'feed') throw new Error('Expected feeding')
    const sheep = feeding.interaction.request.exchangeCatalog?.find(entry => entry.from.sheep === 1 && entry.to.food === 2)
    expect(sheep).toBeDefined()
    const food = feeding.state.players[0]!.resources.food
    const cooked = ok(session.resolveChoice(0, 'confirm', { selections: [{ sourceId: sheep!.sourceId, exchangeIndex: sheep!.exchangeIndex, count: 2 }] }))
    expect(cooked.state.players[0]!.resources).toMatchObject({ sheep: 0, food: food + 4 })
    expect(cooked.state.events).toContainEqual(expect.objectContaining({ type: 'harvest.feedConverted', cost: { sheep: 2 }, food: { food: 4 } }))
  })

  it('applies the same prohibition during the final harvest and finishes scoring', () => {
    const session = setup('sheep', 14)
    const pending = advance(session)
    expect(pending.state.round).toBe(14)
    expect(pending.state.roundPhase).toBe('breeding')
    const opened = ok(session.takeAnytimeAction(0, 'exchange'))
    expect(cookingOptions(opened)).toEqual([])
    ok(session.resolveChoice(0, 'cancel'))
    ok(session.resolveChoice(0, 'confirm', { zones: [{ id: 'parents', zoneType: 'pasture', animalType: 'sheep', animalCount: 3 }] }))
    const completed = advance(session, 'finished')
    expect(completed.state.gameOver).toBe(true)
    expect(completed.scores).toHaveLength(2)
    expect(completed.state.players[0]!.resources.sheep).toBe(3)
  })

  it('ends the prohibition before an onEndHarvest animal gain is cooked', () => {
    const id = 'CUSTOM_AfterBreedSheep'
    const card: CustomCardData = { cardType: 'minor', cardJson: { id, name: 'After Breed Sheep', deck: 'CUSTOM', number: 0, desc: [] } }
    const impl: CardImpl = { effect: { id, onEndHarvest: () => ({ type: 'leaf', actionId: 'gain', sourceCard: id, params: { sheep: 1 } }) } }
    const session = setup('sheep', 4, false, [card], undefined, { [id]: impl })
    advance(session)
    const afterBreed = ok(session.resolveChoice(0, 'confirm', { zones: [{ id: 'parents', zoneType: 'pasture', animalType: 'sheep', animalCount: 3 }] }))
    expect(afterBreed.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'animal-reorg' } })
    expect(afterBreed.state.roundPhase).toBe('harvest')
    expect(afterBreed.state.players[0]!.resources.sheep).toBe(4)
    const opened = ok(session.takeAnytimeAction(0, 'exchange'))
    const recipe = cookingOptions(opened).find(option => option.effectPreview?.kind === 'resourceExchange' && (option.effectPreview.resourcesPaid?.sheep ?? 0) > 0)
    expect(recipe).toBeDefined()
    const food = opened.state.players[0]!.resources.food
    const cooked = ok(session.resolveChoice(0, `bulk:${recipe!.value.split(':')[1]}=1`))
    expect(cooked.state.players[0]!.resources).toMatchObject({ sheep: 3, food: food + 2 })
    ok(session.resolveChoice(0, 'confirm', { zones: [{ id: 'parents', zoneType: 'pasture', animalType: 'sheep', animalCount: 3 }] }))
    expect(advance(session, 'finished').state.round).toBe(5)
  })

  it('starts breeding only after the end-feeding animal gain is cooked and housed', () => {
    const id = 'CUSTOM_EndFeedingSheep'
    const card: CustomCardData = { cardType: 'minor', cardJson: { id, name: 'End Feeding Sheep', deck: 'CUSTOM', number: 0, desc: [] } }
    const impl: CardImpl = { effect: { id, onEndHarvestFeedingPhase: () => ({ type: 'leaf', actionId: 'gain', sourceCard: id, params: { sheep: 1 } }) } }
    const session = setup('sheep', 4, false, [card], undefined, { [id]: impl })
    const pending = advance(session)
    expect(pending.state.roundPhase).toBe('feeding')
    expect(pending.state.completedFeedingPhases).toBe(1)
    expect(pending.state.players[0]!.resources.sheep).toBe(3)
    expect(pending.state.events.filter(event => event.type === 'harvest.phaseStarted' && event.harvestPhase === 'breeding')).toEqual([])
    const opened = ok(session.takeAnytimeAction(0, 'exchange'))
    const recipe = cookingOptions(opened)[0]!
    expect(recipe).toBeDefined()
    const cooked = ok(session.resolveChoice(0, `bulk:${recipe.value.split(':')[1]}=1`))
    expect(cooked.state.players[0]!.resources).toMatchObject({ sheep: 2, food: 98 })
    const ordinaryBreed = ok(session.resolveChoice(0, 'confirm', { zones: [{ id: 'parents', zoneType: 'pasture', animalType: 'sheep', animalCount: 2 }] }))
    expect(ordinaryBreed.state.roundPhase).toBe('breeding')
    expect(ordinaryBreed.state.completedFeedingPhases).toBe(1)
    expect(ordinaryBreed.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'animal-reorg' } })
    expect(ordinaryBreed.state.players[0]!.resources.sheep).toBe(3)
    const events = ordinaryBreed.state.events
    const gainIndex = events.findIndex(event => event.type === 'resource.moved' && event.sourceCardId === id && event.resources.sheep === 1)
    const cookingIndex = events.findIndex(event => event.type === 'resource.exchanged' && event.paid.sheep === 1)
    const breedingIndex = events.findIndex(event => event.type === 'harvest.phaseStarted' && event.harvestPhase === 'breeding')
    expect(gainIndex).toBeGreaterThan(-1)
    expect(cookingIndex).toBeGreaterThan(gainIndex)
    expect(breedingIndex).toBeGreaterThan(cookingIndex)
    expect(events.filter(event => event.type === 'harvest.phaseStarted' && event.harvestPhase === 'breeding')).toHaveLength(1)
    expect(events.filter(event => event.type === 'resource.paid' && event.paymentFor === 'feeding' && event.actorPlayerId === ordinaryBreed.state.players[0]!.id)).toHaveLength(1)
    const breedMenu = ok(session.takeAnytimeAction(0, 'exchange'))
    expect(cookingOptions(breedMenu)).toEqual([])
    ok(session.resolveChoice(0, 'cancel'))
    ok(session.resolveChoice(0, 'confirm', { zones: [{ id: 'parents', zoneType: 'pasture', animalType: 'sheep', animalCount: 3 }] }))
    const completed = advance(session, 'finished')
    expect(completed.state.round).toBe(5)
    expect(completed.state.completedFeedingPhases).toBe(1)
    expect(completed.state.players[0]!.resources).toMatchObject({ sheep: 3, food: 98 })
  })

  it('still cooks an animal received from a work-phase action before housing it', () => {
    const session = setup('sheep', 5)
    const pending = ok(session.takeAction(0, 'sheep-market'))
    expect(pending.state.roundPhase).toBe('work')
    expect(pending.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'animal-reorg' } })
    const host = session.peekEnginePendingEnvelope()?.hostNodeId
    const before = pending.state.players[0]!.resources.sheep
    const food = pending.state.players[0]!.resources.food
    const opened = ok(session.takeAnytimeAction(0, 'exchange'))
    const recipe = cookingOptions(opened)[0]!
    expect(recipe).toBeDefined()
    const cooked = ok(session.resolveChoice(0, `bulk:${recipe.value.split(':')[1]}=1`))
    expect(cooked.state.players[0]!.resources).toMatchObject({ sheep: before - 1, food: food + 2 })
    expect(cooked.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'animal-reorg' } })
    expect(session.peekEnginePendingEnvelope()?.hostNodeId).toBe(host)
  })

  it.each(['C084_PerennialRye', 'D167_PureBreeder'] as const)('forbids cooking %s parents and newborns until they are housed', card => {
    const session = setup('sheep', 5, false, [], card)
    const pending = card === 'C084_PerennialRye'
      ? ok(session.takeAnytimeAction(0, 'C84-perennial-rye-anytime'))
      : advance(session)
    expect(pending.state.roundPhase).not.toBe('breeding')
    expect(pending.state.players[0]!.resources.sheep).toBe(3)
    if (pending.interaction.stateId !== 'wait' || pending.interaction.request.kind !== 'animal-reorg') throw new Error('Expected newborn placement')
    expect(pending.interaction.request.reserveCooking).toBeUndefined()
    if (card === 'C084_PerennialRye') expect(pending.state.players[0]!.resources.grain).toBe(0)
    expect(pending.state.events).toContainEqual(expect.objectContaining({
      type: 'farm.animalBred', source: 'cardEffect', sourceCardId: card, animals: { sheep: 1 },
    }))
    const blocked = ok(session.takeAnytimeAction(0, 'exchange'))
    expect(cookingOptions(blocked)).toEqual([])
    ok(session.resolveChoice(0, 'cancel'))
    const placed = ok(session.resolveChoice(0, 'confirm', { zones: [{ id: 'parents', zoneType: 'pasture', animalType: 'sheep', animalCount: 3 }] }))
    if (card === 'D167_PureBreeder') expect(placed.state.round).toBe(6)
    else expect(placed.state.round).toBe(5)
    expect(placed.interaction.stateId).toBe('idle')
    expect(placed.state.events.filter(event => event.type === 'farm.animalBred' && event.sourceCardId === card))
      .toEqual([expect.objectContaining({ animals: { sheep: 1 } })])
    const food = placed.state.players[0]!.resources.food
    const opened = ok(session.takeAnytimeAction(0, 'exchange'))
    const recipe = cookingOptions(opened)[0]!
    expect(recipe).toBeDefined()
    const cooked = ok(session.resolveChoice(0, `bulk:${recipe.value.split(':')[1]}=3`))
    expect(cooked.state.players[0]!.resources).toMatchObject({ sheep: 0, food: food + 6 })
  })
})

describe('harvest breeding protects only the parents and the newborn from cooking', () => {
  const breedingReorganization = (response: SessionResponse) => {
    if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'animal-reorg') throw new Error('Expected breeding placement')
    expect(response.state.roundPhase).toBe('breeding')
    return { request: response.interaction.request, requestKey: response.interaction.requestKey }
  }
  const sheepRecipe = (request: ReturnType<typeof breedingReorganization>['request'], count: number) => {
    const recipe = request.reserveCooking?.catalog.find(entry => entry.sourceId === 'Major_Fireplace1' && entry.from.sheep === 1)
    if (!recipe) throw new Error('missing Fireplace sheep recipe')
    return [{ sourceId: recipe.sourceId, exchangeIndex: recipe.exchangeIndex, count }]
  }

  it('cooks sheep beyond the two parents and the newborn, but never below them', () => {
    const session = setup('sheep', 4, false, [], undefined, undefined, state => {
      state.players[0]!.resources.sheep = 4
      state.players[0]!.pastures[0]!.animalCount = 4
    })
    const { request, requestKey } = breedingReorganization(advance(session))
    expect(session.getState().state.players[0]!.resources.sheep).toBe(5)
    expect(request.reserveCooking?.available).toEqual({ sheep: 2 })
    const keepThree = [{ id: 'parents', zoneType: 'pasture', animalType: 'sheep', animalCount: 3 }]
    const tooMany = session.resolveChoice(0, 'cook-reserve', { requestKey, zones: [{ ...keepThree[0]!, animalCount: 2 }], exchanges: sheepRecipe(request, 3) })
    expect(tooMany.ok).toBe(false)
    expect(tooMany.state.players[0]!.resources.sheep).toBe(5)
    const food = tooMany.state.players[0]!.resources.food
    const cooked = ok(session.resolveChoice(0, 'cook-reserve', { requestKey, zones: keepThree, exchanges: sheepRecipe(request, 2) }))
    expect(cooked.state.players[0]!.resources).toMatchObject({ sheep: 3, food: food + 4 })
    expect(breedingReorganization(cooked).request.reserveCooking).toBeUndefined()
    const menu = ok(session.takeAnytimeAction(0, 'exchange'))
    expect(cookingOptions(menu)).toEqual([])
    ok(session.resolveChoice(0, 'cancel'))
    const placed = ok(session.resolveChoice(0, 'confirm', { zones: keepThree }))
    expect(placed.state.events).toContainEqual(expect.objectContaining({ type: 'farm.animalBred', animals: { sheep: 1 } }))
    expect(advance(session, 'finished').state.players[0]!.resources.sheep).toBe(3)
  })

  it('lets an animal type that did not breed be cooked during breeding', () => {
    const session = setup('sheep', 4, false, [], undefined, undefined, state => {
      const player = state.players[0]!
      player.resources.cattle = 1
      player.houseAnimals = { [`${player.roomTiles[0]!.row}-${player.roomTiles[0]!.col}`]: 'cattle' }
    })
    const { request, requestKey } = breedingReorganization(advance(session))
    expect(request.reserveCooking?.available).toEqual({ cattle: 1 })
    const recipe = request.reserveCooking!.catalog.find(entry => entry.from.cattle === 1)!
    const zones = request.zones.map(zone => zone.zoneType === 'house' ? { ...zone, animalType: null, animalCount: 0 } : zone)
    const food = session.getState().state.players[0]!.resources.food
    const cooked = ok(session.resolveChoice(0, 'cook-reserve', {
      requestKey, zones, exchanges: [{ sourceId: recipe.sourceId, exchangeIndex: recipe.exchangeIndex, count: 1 }],
    }))
    expect(cooked.state.players[0]!.resources).toMatchObject({ sheep: 3, cattle: 0, food: food + 3 })
  })

  it("protects the single parent that Dolly's Mother lets breed", () => {
    const session = setup('sheep', 4, false, [], undefined, undefined, state => {
      state.players[0]!.minorPlayed.push('E084_DollysMother')
      state.players[0]!.resources.sheep = 2
    })
    const { request } = breedingReorganization(advance(session))
    expect(session.getState().state.players[0]!.resources.sheep).toBe(3)
    expect(session.getState().state.harvestBirths?.[session.getState().state.players[0]!.id]?.parents).toEqual({ sheep: 1 })
    expect(request.reserveCooking?.available).toEqual({ sheep: 1 })
  })

  it.each([{ kept: 2, housed: {} }, { kept: 3, housed: { sheep: 1 } }])('keeps the old prohibition and settles a retained game saved in the previous format: $kept kept', ({ kept, housed }) => {
    const session = setup('sheep', 4, false, [], undefined, undefined, state => {
      state.players[0]!.resources.sheep = 4
      state.players[0]!.pastures[0]!.animalCount = 4
    })
    advance(session)
    const saved = JSON.parse(JSON.stringify({ state: session.getState().state, sessionCursor: session.createSessionPrivateCursor() }))
    const owner = saved.state.players[0].id
    delete saved.state.harvestBirths
    saved.state.harvestBreedPlacement = { [owner]: { minimums: { sheep: 3 }, animalCounts: { sheep: 5, boar: 0, cattle: 0 } } }
    const retained = new GameSession(saved)
    sessions.push(retained)
    const pending = breedingReorganization(retained.getState())
    expect(retained.getState().state).not.toHaveProperty('harvestBreedPlacement')
    expect(retained.getState().state.harvestBirths).toEqual({
      [owner]: { parents: { sheep: 2 }, newborns: { sheep: 1 }, cookingClosed: true },
    })
    expect(pending.request.reserveCooking).toBeUndefined()
    const menu = ok(retained.takeAnytimeAction(0, 'exchange'))
    expect(cookingOptions(menu)).toEqual([])
    ok(retained.resolveChoice(0, 'cancel'))
    const placed = ok(retained.resolveChoice(0, 'confirm', { zones: [{ id: 'parents', zoneType: 'pasture', animalType: 'sheep', animalCount: kept }] }))
    expect(placed.state.events.filter(event => event.type === 'farm.animalBred').at(-1)).toMatchObject({ animals: housed })
    expect(advance(retained, 'finished').state.round).toBe(5)
  })
})

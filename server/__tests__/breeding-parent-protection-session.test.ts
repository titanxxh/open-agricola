import { afterEach, describe, expect, it } from 'vitest'
import type { GameState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { createWorkSession } from './_helpers/session-fixtures'
import { TEST_FUEL_EXCHANGE, TEST_FUEL_EXCHANGE_IMPLS } from './_helpers/test-fuel-exchange'

const SHEPHERD = 'CE203_Shepherd'
const LIVESTOCK_KEEPER = 'CWM034_LivestockKeeper'
const RAM = 'CWM102_Ram'
const GIFT_TABLE = 'CFL013_GiftTable'
const FODDER_PLANTER = 'D115_FodderPlanter'
const BOG_PONY = 'M084_BogPony'
const HORSE_BUTCHERY = 'M106_HorseButchery'
const NURSERY = 'CWM057_AnimalNursery'
const DOLLYS_MOTHER = 'E084_DollysMother'
const SHEEP_WALKER = 'B104_SheepWalker'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

function setup(sheep: number, configure?: (state: GameState) => void, moor = false) {
  const session = createWorkSession({ seed: 2197, options: { enableFarmersOfTheMoor: moor }, cardImpls: TEST_FUEL_EXCHANGE_IMPLS, configure(state) {
    state.round = 4
    for (const player of state.players) {
      player.resources.food = 40
      if (moor) player.resources.fuel = 10
      markAllWorkersUsed(state, player)
    }
    const owner = state.players[0]!
    owner.improvements = ['Major_Fireplace1']
    state.availableMajorImprovements = state.availableMajorImprovements.filter(id => id !== 'Major_Fireplace1')
    owner.resources.sheep = sheep
    owner.pastures = [{ id: 'sheep', animalType: 'sheep', animalCount: sheep, tiles: [{ row: 1, col: 1 }, { row: 1, col: 2 }] }]
    owner.stableTiles = [{ row: 1, col: 1 }]
    owner.fenceSegments = ['H-1-1', 'H-1-2', 'H-2-1', 'H-2-2', 'V-1-1', 'V-1-3'].map(edge => ({
      edge, type: 'fence', source: { kind: 'own', ownerPlayerId: owner.id },
    }))
    configure?.(state)
  } })
  sessions.push(session)
  return session
}

function breedingReorganization(session: GameSession, card = RAM, moved = 1) {
  let response = session.performRoundEnd()
  for (let step = 0; step < 24; step++) {
    expect(response.ok, response.error).toBe(true)
    if (response.interaction.stateId !== 'wait') throw new Error('Expected a pending harvest interaction')
    const { request, playerIndex } = response.interaction
    if (request.kind === 'animal-reorg') {
      expect(response.state.roundPhase).toBe('breeding')
      return { request, requestKey: response.interaction.requestKey, state: response.state }
    }
    if (request.kind === 'feed') response = session.resolveChoice(playerIndex, 'confirm', { selections: [] })
    else if (request.kind === 'heating') response = session.resolveChoice(playerIndex, 'confirm', { fuelUsed: request.required, selections: [] })
    else if (request.kind === 'confirm-next-player' || request.kind === 'confirm-player-switch') response = session.resolveChoice(playerIndex, 'confirm')
    else if (request.kind === 'choice') {
      const offer = request.options.find(option => option.sourceCard === card && option.value !== '__skip__'
        && (option.effectPreview?.kind !== 'resourceMovement' || option.effectPreview.resources.sheep === moved))
      response = session.resolveChoice(playerIndex, offer?.value ?? '__skip__')
    } else throw new Error(`Unexpected pre-breeding interaction: ${request.kind}`)
  }
  throw new Error('Breeding placement was not reached')
}

type Pending = ReturnType<typeof breedingReorganization>

const keep = (count: number) => [{ id: 'sheep', zoneType: 'pasture', animalType: 'sheep', animalCount: count }]

function cookSheep(session: GameSession, pending: Pending, kept: number, count: number): SessionResponse {
  const recipe = pending.request.reserveCooking?.catalog.find(entry => entry.sourceId === 'Major_Fireplace1' && entry.from.sheep === 1)
  if (!recipe) throw new Error('missing Fireplace sheep recipe')
  return session.resolveChoice(0, 'cook-reserve', {
    requestKey: pending.requestKey, zones: keep(kept),
    exchanges: [{ sourceId: recipe.sourceId, exchangeIndex: recipe.exchangeIndex, count }],
  })
}

const giftSheep = (response: SessionResponse) => response.state.players[0]!.cardStates[GIFT_TABLE]?.counters?.held

const withGiftTable = (state: GameState) => {
  const owner = state.players[0]!
  owner.minorPlayed = [GIFT_TABLE]
  owner.cardStates[GIFT_TABLE] = { counters: { held: 1 } }
}

type Recipe = ['sheep' | 'fuel', 'sheep' | 'food' | 'stone', number?]

function exchangeCenter(session: GameSession, ...recipes: Recipe[]): SessionResponse {
  const menu = session.takeAnytimeAction(0, 'exchange')
  expect(menu.ok, menu.error).toBe(true)
  if (menu.interaction.stateId !== 'wait' || menu.interaction.request.kind !== 'choice') throw new Error('expected the exchange menu')
  const { options } = menu.interaction.request
  const entries = recipes.map(([paid, gained, count = 1]) => {
    const recipe = options.find(option =>
      option.effectPreview?.kind === 'resourceExchange' && option.sourceCard !== GIFT_TABLE
      && (option.effectPreview.resourcesPaid?.[paid] ?? 0) > 0 && option.effectPreview.resourcesGained?.[gained] !== undefined)
    if (!recipe) throw new Error(`missing ${paid} to ${gained} recipe`)
    return `${recipe.value.split(':')[1]}=${count}`
  })
  return session.resolveChoice(0, `bulk:${entries.join(',')}`)
}

const housedNewborns = (response: SessionResponse) => {
  const births = response.state.events.filter(event => event.type === 'farm.animalBred')
  expect(births).toHaveLength(1)
  return births[0]!.animals
}

describe('breeding protects the recorded parents and every newborn from cooking', () => {
  it('does not count the newborn as housed when cooking the surplus is followed by releasing the parents', () => {
    const session = setup(4)
    const pending = breedingReorganization(session)
    expect(pending.state.players[0]!.resources.sheep).toBe(5)
    expect(pending.request.reserveCooking?.available).toEqual({ sheep: 2 })
    const cooked = cookSheep(session, pending, 3, 2)
    expect(cooked.ok, cooked.error).toBe(true)
    expect(cooked.state.players[0]!.resources.sheep).toBe(3)
    const placed = session.resolveChoice(0, 'confirm', { zones: keep(1) })
    expect(placed.ok, placed.error).toBe(true)
    expect(placed.state.players[0]!.resources.sheep).toBe(1)
    expect(housedNewborns(placed)).toEqual({})
  })

  const withFodderPlanter = (state: GameState) => {
    const owner = state.players[0]!
    owner.occupationPlayed = [SHEPHERD, FODDER_PLANTER]
    owner.resources.grain = 2
    owner.fields = [{ row: 0, col: 1, stacks: [] }, { row: 0, col: 2, stacks: [] }]
  }
  it('protects both Shepherd newborns and keeps the count of housed newborns after cooking', () => {
    const session = setup(4, withFodderPlanter)
    const pending = breedingReorganization(session)
    const owner = pending.state.players[0]!
    expect(owner.resources.sheep).toBe(6)
    expect(pending.state.harvestBirths?.[owner.id]?.parents).toEqual({ sheep: 2 })
    expect(pending.request.reserveCooking?.available).toEqual({ sheep: 2 })
    expect(cookSheep(session, pending, 3, 3).ok).toBe(false)
    const cooked = cookSheep(session, pending, 4, 2)
    expect(cooked.ok, cooked.error).toBe(true)
    expect(cooked.state.players[0]!.resources.sheep).toBe(4)
    if (cooked.interaction.stateId !== 'wait' || cooked.interaction.request.kind !== 'animal-reorg') throw new Error('expected placement')
    expect(cooked.interaction.request.reserveCooking).toBeUndefined()
    const placed = session.resolveChoice(0, 'confirm', { zones: keep(3) })
    expect(housedNewborns(placed)).toEqual({ sheep: 1 })
    expect(placed.state.harvestBreedSummary?.[owner.id]).toEqual({ resources: { sheep: 1 }, animalTypes: 1, animalCount: 1 })
    expect(placed.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0, request: { kind: 'choice' } })
  })

  it('lets a fifth sheep be cooked when Shepherd adds a second newborn', () => {
    const session = setup(5, state => { state.players[0]!.occupationPlayed = [SHEPHERD] })
    const pending = breedingReorganization(session)
    expect(pending.state.players[0]!.resources.sheep).toBe(7)
    expect(pending.request.reserveCooking?.available).toEqual({ sheep: 3 })
    expect(cookSheep(session, pending, 4, 3).ok).toBe(true)
    const placed = session.resolveChoice(0, 'confirm', { zones: keep(4) })
    expect(housedNewborns(placed)).toEqual({ sheep: 2 })
  })

  it('protects the extra newborn that Livestock Keeper adds', () => {
    const session = setup(4, state => {
      const owner = state.players[0]!
      owner.occupationPlayed = [LIVESTOCK_KEEPER]
      owner.cardStates[LIVESTOCK_KEEPER] = { extraData: { usedRound: state.round, animal: 'sheep' } }
    })
    const pending = breedingReorganization(session)
    expect(pending.state.players[0]!.resources.sheep).toBe(6)
    expect(pending.request.reserveCooking?.available).toEqual({ sheep: 2 })
    expect(cookSheep(session, pending, 3, 3).ok).toBe(false)
    expect(cookSheep(session, pending, 4, 2).ok).toBe(true)
    const placed = session.resolveChoice(0, 'confirm', { zones: keep(4) })
    expect(housedNewborns(placed)).toEqual({ sheep: 2 })
  })

  it('counts the Ram as one parent and leaves the Gift Table sheep cookable', () => {
    const session = setup(2, state => {
      const owner = state.players[0]!
      owner.minorPlayed = [RAM, GIFT_TABLE]
      owner.cardStates[GIFT_TABLE] = { counters: { held: 1 } }
    })
    const pending = breedingReorganization(session)
    const owner = pending.state.players[0]!
    expect(owner.minorPlayed).toContain(RAM)
    expect(owner.resources.sheep).toBe(3)
    expect(pending.state.harvestBirths?.[owner.id]?.parents).toEqual({ sheep: 1 })
    expect(pending.request.reserveCooking?.available).toEqual({ sheep: 1 })
    expect(cookSheep(session, pending, 1, 2).ok).toBe(false)
    const cooked = cookSheep(session, pending, 2, 1)
    expect(cooked.ok, cooked.error).toBe(true)
    expect(giftSheep(cooked)).toBe(0)
    const placed = session.resolveChoice(0, 'confirm', { zones: keep(2) })
    expect(placed.ok, placed.error).toBe(true)
    expect(housedNewborns(placed)).toEqual({ sheep: 1 })
  })

  it('houses the newborn with both parents when the Gift Table sheep is released', () => {
    const session = setup(3, withGiftTable)
    const pending = breedingReorganization(session)
    const owner = pending.state.players[0]!
    expect(owner.resources.sheep).toBe(4)
    expect(pending.state.harvestBirths?.[owner.id]?.parents).toEqual({ sheep: 2 })
    expect(pending.request.reserveCooking?.available).toEqual({ sheep: 1 })
    const placed = session.resolveChoice(0, 'confirm', { zones: keep(3) })
    expect(placed.ok, placed.error).toBe(true)
    expect(housedNewborns(placed)).toEqual({ sheep: 1 })
    expect(giftSheep(placed)).toBe(0)
  })

  it('does not count the newborn when a parent is released alongside the Gift Table sheep', () => {
    const session = setup(3, withGiftTable)
    breedingReorganization(session)
    const placed = session.resolveChoice(0, 'confirm', { zones: keep(2) })
    expect(placed.ok, placed.error).toBe(true)
    expect(housedNewborns(placed)).toEqual({})
    expect(giftSheep(placed)).toBe(1)
  })
})

describe('animals that arrive or leave after the birth', () => {
  it('clears the Gift Table marker when every sheep is released', () => {
    const session = setup(3, withGiftTable)
    breedingReorganization(session)
    const placed = session.resolveChoice(0, 'confirm', { zones: [{ id: 'sheep', zoneType: 'pasture', animalType: null, animalCount: 0 }] })
    expect(placed.ok, placed.error).toBe(true)
    expect(placed.state.players[0]!.resources.sheep).toBe(0)
    expect(giftSheep(placed)).toBe(0)
  })

  it('houses the newborn after a sheep bought during the placement is cooked', () => {
    const session = setup(2, state => { state.players[0]!.minorPlayed = [TEST_FUEL_EXCHANGE] }, true)
    const pending = breedingReorganization(session)
    expect(pending.request.reserveCooking).toBeUndefined()
    const bought = exchangeCenter(session, ['fuel', 'sheep'])
    expect(bought.ok, bought.error).toBe(true)
    expect(bought.state.players[0]!.resources.sheep).toBe(4)
    if (bought.interaction.stateId !== 'wait' || bought.interaction.request.kind !== 'animal-reorg') throw new Error('expected placement')
    expect(bought.interaction.request.reserveCooking?.available).toEqual({ sheep: 1 })
    const offer = { ...pending, request: bought.interaction.request }
    expect(cookSheep(session, offer, 2, 2).ok).toBe(false)
    const cooked = cookSheep(session, offer, 3, 1)
    expect(cooked.ok, cooked.error).toBe(true)
    const placed = session.resolveChoice(0, 'confirm', { zones: keep(3) })
    expect(placed.ok, placed.error).toBe(true)
    expect(housedNewborns(placed)).toEqual({ sheep: 1 })
  })

  it('stops protecting a newborn that moved to the Animal Nursery', () => {
    const session = setup(4, state => { state.players[0]!.minorPlayed = [NURSERY] })
    const pending = breedingReorganization(session, NURSERY)
    const owner = pending.state.players[0]!
    expect(owner.cardStates[NURSERY]?.extraData?.nursery).toEqual({ sheep: 1 })
    expect(owner.resources.sheep).toBe(4)
    expect(pending.request.reserveCooking?.available).toEqual({ sheep: 2 })
    expect(cookSheep(session, pending, 1, 3).ok).toBe(false)
    const cooked = cookSheep(session, pending, 2, 2)
    expect(cooked.ok, cooked.error).toBe(true)
    const placed = session.resolveChoice(0, 'confirm', { zones: keep(2) })
    expect(placed.ok, placed.error).toBe(true)
    expect(placed.state.players[0]!.resources.sheep).toBe(2)
    expect(housedNewborns(placed)).toEqual({ sheep: 1 })
  })
  it('protects only the parent when every newborn moved to the Animal Nursery', () => {
    const session = setup(3, state => {
      const owner = state.players[0]!
      owner.minorPlayed = [DOLLYS_MOTHER, NURSERY]
      owner.occupationPlayed = [LIVESTOCK_KEEPER]
      owner.cardStates[LIVESTOCK_KEEPER] = { extraData: { usedRound: state.round, animal: 'sheep' } }
    })
    const pending = breedingReorganization(session, NURSERY, 2)
    const owner = pending.state.players[0]!
    expect(owner.cardStates[NURSERY]?.extraData?.nursery).toEqual({ sheep: 2 })
    expect(pending.state.harvestBirths?.[owner.id]).toEqual({ parents: { sheep: 1 }, newborns: { sheep: 2 }, offFarm: { sheep: 2 } })
    expect(owner.resources.sheep).toBe(3)
    expect(pending.request.reserveCooking?.available).toEqual({ sheep: 2 })
    expect(cookSheep(session, pending, 0, 3).ok).toBe(false)
    const cooked = cookSheep(session, pending, 1, 2)
    expect(cooked.ok, cooked.error).toBe(true)
    const placed = session.resolveChoice(0, 'confirm', { zones: keep(1) })
    expect(placed.ok, placed.error).toBe(true)
    expect(housedNewborns(placed)).toEqual({ sheep: 2 })
  })

  it.each([
    { sheep: 5, kept: 2, housed: {} },
    { sheep: 5, kept: 3, housed: { sheep: 1 } },
    { sheep: 2, kept: 2, housed: { sheep: 1 } },
  ])('pays a sheep for stone from the other sheep before the parents: $sheep sheep, $kept kept', ({ sheep, kept, housed }) => {
    const session = setup(sheep, state => { state.players[0]!.occupationPlayed = [SHEEP_WALKER] })
    const pending = breedingReorganization(session)
    const owner = pending.state.players[0]!
    const paid = exchangeCenter(session, ['sheep', 'stone'])
    expect(paid.ok, paid.error).toBe(true)
    expect(paid.state.players[0]!.resources).toMatchObject({ sheep, stone: 1 })
    expect(paid.state.harvestBirths?.[owner.id]?.parents).toEqual({ sheep: sheep > 2 ? 2 : 1 })
    const placed = session.resolveChoice(0, 'confirm', { zones: keep(kept) })
    expect(placed.ok, placed.error).toBe(true)
    expect(housedNewborns(placed)).toEqual(housed)
  })
  it('accepts one batch that pays a parent for stone, buys a sheep and cooks a sheep', () => {
    const session = setup(3, state => {
      state.players[0]!.occupationPlayed = [SHEEP_WALKER]
      state.players[0]!.minorPlayed = [TEST_FUEL_EXCHANGE]
    }, true)
    const pending = breedingReorganization(session)
    const owner = pending.state.players[0]!
    expect(owner.resources.sheep).toBe(4)
    const tooMany = exchangeCenter(session, ['sheep', 'stone', 2], ['fuel', 'sheep'], ['sheep', 'food', 2])
    expect(tooMany.ok).toBe(false)
    session.resolveChoice(0, 'cancel')
    const traded = exchangeCenter(session, ['sheep', 'stone', 2], ['fuel', 'sheep'], ['sheep', 'food'])
    expect(traded.ok, traded.error).toBe(true)
    expect(traded.state.players[0]!.resources).toMatchObject({ sheep: 2, stone: 2 })
    expect(traded.state.harvestBirths?.[owner.id]).toEqual({ parents: { sheep: 1 }, newborns: { sheep: 1 } })
    const placed = session.resolveChoice(0, 'confirm', { zones: keep(2) })
    expect(placed.ok, placed.error).toBe(true)
    expect(housedNewborns(placed)).toEqual({ sheep: 1 })
  })

  it('keeps a newborn on the Animal Nursery housed and stops protecting the parent that was released', () => {
    const session = setup(4, state => {
      const [owner, other] = state.players
      owner!.minorPlayed = [NURSERY]
      other!.resources.boar = 2
      other!.pastures = [{ id: 'boar', animalType: 'boar', animalCount: 2, tiles: [{ row: 1, col: 1 }, { row: 1, col: 2 }] }]
      other!.stableTiles = [{ row: 1, col: 1 }]
      other!.fenceSegments = owner!.fenceSegments.map(segment => ({ ...segment, source: { kind: 'own', ownerPlayerId: other!.id } }))
    })
    breedingReorganization(session, NURSERY)
    const placed = session.resolveChoice(0, 'confirm', { zones: keep(1) })
    expect(placed.ok, placed.error).toBe(true)
    const owner = placed.state.players[0]!
    expect(owner.resources.sheep).toBe(1)
    expect(owner.cardStates[NURSERY]?.extraData?.nursery).toEqual({ sheep: 1 })
    expect(placed.state.events.filter(event => event.type === 'farm.animalBred').map(event => event.animals))
      .toEqual([{ sheep: 1 }, { boar: 1 }])
    expect(placed.state.roundPhase).toBe('breeding')
    expect(placed.state.harvestBirths?.[owner.id]).toEqual({
      parents: { sheep: 1 }, newborns: { sheep: 1 }, offFarm: { sheep: 1 }, settled: true,
    })
  })
})

describe('cooking during breeding spends the animal that did not breed', () => {
  it('spends the Gift Table sheep instead of the newborn in the reorganization panel', () => {
    const session = setup(3, withGiftTable)
    const pending = breedingReorganization(session)
    const cooked = cookSheep(session, pending, 3, 1)
    expect(cooked.ok, cooked.error).toBe(true)
    expect(cooked.state.players[0]!.resources.sheep).toBe(3)
    expect(giftSheep(cooked)).toBe(0)
    const placed = session.resolveChoice(0, 'confirm', { zones: keep(3) })
    expect(placed.ok, placed.error).toBe(true)
    expect(housedNewborns(placed)).toEqual({ sheep: 1 })
  })

  it('spends the Gift Table sheep instead of a parent in the Exchange Center', () => {
    const session = setup(3, withGiftTable)
    breedingReorganization(session)
    const cooked = exchangeCenter(session, ['sheep', 'food'])
    expect(cooked.ok, cooked.error).toBe(true)
    expect(cooked.state.players[0]!.resources.sheep).toBe(3)
    expect(giftSheep(cooked)).toBe(0)
    const placed = session.resolveChoice(0, 'confirm', { zones: keep(3) })
    expect(placed.ok, placed.error).toBe(true)
    expect(housedNewborns(placed)).toEqual({ sheep: 1 })
  })

  it('keeps the Gift Table sheep while another surplus sheep can be cooked', () => {
    const session = setup(4, withGiftTable)
    const pending = breedingReorganization(session)
    expect(pending.state.players[0]!.resources.sheep).toBe(5)
    expect(pending.request.reserveCooking?.available).toEqual({ sheep: 2 })
    const first = cookSheep(session, pending, 4, 1)
    expect(first.ok, first.error).toBe(true)
    expect(giftSheep(first)).toBe(1)
    const second = cookSheep(session, pending, 3, 1)
    expect(second.ok, second.error).toBe(true)
    expect(giftSheep(second)).toBe(0)
  })

  const keepHorses = (count: number) => [{ id: 'sheep', zoneType: 'pasture', animalType: 'horse', animalCount: count }]
  const lyingHorses = (response: SessionResponse) =>
    (response.state.players[0]!.cardStates[BOG_PONY]?.extraData as { lyingHorseCount?: number } | undefined)?.lyingHorseCount ?? 0
  const withLyingHorse = (state: GameState) => {
    const owner = state.players[0]!
    owner.minorPlayed = [BOG_PONY, HORSE_BUTCHERY]
    owner.cardStates[BOG_PONY] = { extraData: { lyingHorseCount: 1 } }
    Object.assign(owner.resources, { sheep: 1, horse: 3 })
    owner.pastures[0] = { ...owner.pastures[0]!, animalType: 'horse', animalCount: 3 }
    owner.houseAnimals = { [`${owner.roomTiles[0]!.row}-${owner.roomTiles[0]!.col}`]: 'sheep' }
  }
  const butcher = (session: GameSession, pending: Pending, animal: 'horse' | 'sheep', zones: unknown[]) => {
    const recipe = pending.request.reserveCooking?.catalog.find(entry => entry.sourceId === HORSE_BUTCHERY && entry.from[animal] === 1)
    if (!recipe) throw new Error(`missing Horse Butchery recipe for ${animal}`)
    return session.resolveChoice(0, 'cook-reserve', {
      requestKey: pending.requestKey, zones,
      exchanges: [{ sourceId: recipe.sourceId, exchangeIndex: recipe.exchangeIndex, count: 1 }],
    })
  }

  it('spends the lying Bog Pony horse instead of the newborn horse', () => {
    const session = setup(0, withLyingHorse, true)
    const pending = breedingReorganization(session)
    const owner = pending.state.players[0]!
    expect(owner.resources.horse).toBe(4)
    expect(pending.state.harvestBirths?.[owner.id]?.parents).toEqual({ horse: 2 })
    expect(pending.request.reserveCooking?.available).toEqual({ sheep: 1, horse: 1 })
    const house = pending.request.zones.filter(zone => zone.zoneType === 'house')
    const cooked = butcher(session, pending, 'horse', [...house, ...keepHorses(3)])
    expect(cooked.ok, cooked.error).toBe(true)
    expect(cooked.state.players[0]!.resources.horse).toBe(3)
    expect(cooked.state.players[0]!.pastures[0]!.animalCount).toBe(3)
    expect(lyingHorses(cooked)).toBe(0)
    const placed = session.resolveChoice(0, 'confirm', { zones: [...house, ...keepHorses(3)] })
    expect(placed.ok, placed.error).toBe(true)
    expect(housedNewborns(placed)).toEqual({ horse: 1 })
  })

  it('leaves the lying Bog Pony horse alone when a sheep is cooked', () => {
    const session = setup(0, withLyingHorse, true)
    const pending = breedingReorganization(session)
    const house = pending.request.zones.filter(zone => zone.zoneType === 'house')
      .map(zone => ({ ...zone, animalType: null, animalCount: 0 }))
    const cooked = butcher(session, pending, 'sheep', [...house, ...keepHorses(4)])
    expect(cooked.ok, cooked.error).toBe(true)
    expect(cooked.state.players[0]!.resources).toMatchObject({ sheep: 0, horse: 4 })
    expect(lyingHorses(cooked)).toBe(1)
  })
})

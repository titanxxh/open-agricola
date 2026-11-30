import { afterEach, describe, expect, it } from 'vitest'
import type { AnimalKey } from '../../shared/contract/animals'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { takeMajorImprovementFromSupply } from '../../shared/cards/major/supply'
import { markAllWorkersUsed } from '../../shared/domain/player'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { sessionOptions } from './_helpers/card-regression-session'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import { createWorkSession } from './_helpers/session-fixtures'

const NURSERY = 'CWM057_AnimalNursery'
const RAM = 'CWM102_Ram'
const LOOM = 'B039_Loom'
const FIREPLACE = 'Major_Fireplace1'
const BOG_PONY = 'M084_BogPony'
const REEVE = 'A135_AnimalReeve'
const LIE_HORSE = 'M084-bog-pony-anytime'

type Counts = Partial<Record<AnimalKey, number>>
type PastureSpec = { animal: AnimalKey; count: number }

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach((session) => session.dispose()))

/** One two-space pasture (capacity 4), or two one-space pastures (capacity 2 each). */
function setPastures(player: PlayerState, pastures: PastureSpec[]) {
  const own = { kind: 'own' as const, ownerPlayerId: player.id }
  if (pastures.length === 1) {
    player.pastures = [{
      id: 'pasture-1', tiles: [{ row: 0, col: 1 }, { row: 0, col: 2 }],
      animalType: pastures[0]!.animal, animalCount: pastures[0]!.count, stableCount: 0,
    }]
    player.fenceSegments = ['H-0-1', 'H-0-2', 'H-1-1', 'H-1-2', 'V-0-1', 'V-0-3']
      .map((edge) => ({ edge, type: 'fence' as const, source: own }))
    return
  }
  player.pastures = pastures.map((pasture, index) => ({
    id: `pasture-${index + 1}`, tiles: [{ row: 0, col: index + 1 }],
    animalType: pasture.animal, animalCount: pasture.count, stableCount: 0,
  }))
  player.fenceSegments = ['H-0-1', 'H-0-2', 'H-1-1', 'H-1-2', 'V-0-1', 'V-0-2', 'V-0-3']
    .map((edge) => ({ edge, type: 'fence' as const, source: own }))
}

/** Animals already on the card. */
function placeOnNursery(player: PlayerState, animals: Counts) {
  player.cardStates[NURSERY] = { extraData: { nursery: { ...animals } } }
}

function setup({ round, harvest, configure }: {
  round: number
  harvest: boolean
  configure: (state: GameState, player: PlayerState) => void
}) {
  const session = createWorkSession({ seed: 5701, configure: (state) => {
    state.round = round
    // Sheep Market is open with 1 sheep, so taking it starts an ordinary reorganization.
    state.roundActionOrder = ['sheep-market', ...state.roundActionOrder.filter((id) => id !== 'sheep-market')]
    state.actionSpaces.find((space) => space.id === 'sheep-market')!.resources.sheep = 1
    for (const player of state.players) {
      player.minorHand = ['__test_placeholder__']
      player.occupationHand = ['__test_placeholder__']
      player.resources.food = 20
      if (harvest) markAllWorkersUsed(state, player)
    }
    const player = state.players[0]!
    player.minorPlayed = [NURSERY]
    configure(state, player)
  } })
  sessions.push(session)
  return session
}

/** The farm is full: 4 sheep in the pasture and 1 sheep as the house pet. */
const fullSheepFarm = (_state: GameState, player: PlayerState) => {
  setPastures(player, [{ animal: 'sheep', count: 4 }])
  player.houseAnimals = { '2-0': 'sheep' }
  player.resources.sheep = 5
}

const ok = (response: SessionResponse) => {
  expect(response.ok, response.error).toBe(true)
  return response
}

const isNurseryChoice = (response: SessionResponse) =>
  response.interaction.stateId === 'wait' && sessionOptions(response).some((option) => option.sourceCard === NURSERY)

const isReorg = (response: SessionResponse, playerIndex = 0) =>
  response.interaction.stateId === 'wait' && response.interaction.request.kind === 'animal-reorg'
  && response.interaction.playerIndex === playerIndex

/** Plays through unrelated harvest steps until `stop` holds or the game is back in a work phase. */
function advance(session: GameSession, initial: SessionResponse, stop: (response: SessionResponse) => boolean) {
  let response = ok(initial)
  for (let step = 0; step < 40; step += 1) {
    if (stop(response)) return response
    const interaction = response.interaction
    if (interaction.stateId !== 'wait') return response
    const { playerIndex, request } = interaction
    if (request.kind === 'confirm-next-player' || request.kind === 'confirm-player-switch') {
      response = ok(session.resolveChoice(request.kind === 'confirm-player-switch' ? request.fromPlayerIndex : playerIndex, 'confirm'))
    } else if (request.kind === 'heating') {
      response = ok(session.resolveChoice(playerIndex, 'confirm', { fuelUsed: request.required, woodToFuel: 0 }))
    } else if (request.kind === 'feed') {
      response = ok(session.resolveChoice(playerIndex, 'confirm', { selections: [] }))
    } else if (request.kind === 'animal-reorg') {
      response = ok(session.resolveChoice(playerIndex, 'confirm', { zones: request.zones }))
    } else if (sessionOptions(response).some((option) => option.value === '__skip__')) {
      response = ok(session.resolveChoice(playerIndex, '__skip__'))
    } else {
      throw new Error(`unexpected interaction ${JSON.stringify(interaction)}`)
    }
  }
  throw new Error('harvest did not settle')
}

const toWork = (session: GameSession, response: SessionResponse) =>
  advance(session, response, (current) => current.interaction.stateId === 'idle' && current.state.roundPhase === 'work')

const nursery = (response: SessionResponse) =>
  response.state.players[0]!.cardStates[NURSERY]?.extraData?.nursery
const sheepScore = (response: SessionResponse) =>
  response.scores[0]!.categories.find((category) => category.key === 'sheeps')
const bonusFrom = (response: SessionResponse, cardId: string) =>
  response.scores[0]!.categories.flatMap((category) => category.entries ?? [])
    .filter((entry) => 'cardId' in entry && entry.cardId === cardId)
const ownEvents = (response: SessionResponse, type: string) => response.state.events.filter((event) =>
  event.type === type && (event.targetPlayerId ?? event.actorPlayerId) === response.state.players[0]!.id)
const placeOption = (response: SessionResponse, animals: Counts) => sessionOptions(response).find((option) =>
  option.sourceCard === NURSERY && option.effectPreview?.kind === 'resourceMovement'
  && JSON.stringify(option.effectPreview.resources) === JSON.stringify(animals))
const loomFood = (response: SessionResponse) => response.state.events
  .filter((event) => event.type === 'resource.moved' && event.sourceCardId === LOOM)
  .reduce((sum, event) => sum + (event.type === 'resource.moved' ? event.resources.food ?? 0 : 0), 0)

describe('CWM057_AnimalNursery', () => {
  it('takes a newborn that finds no room on the farm and counts it only at scoring', () => {
    const session = setup({ round: 4, harvest: true, configure: (state, player) => {
      fullSheepFarm(state, player)
      player.minorPlayed.push(LOOM)
    } })

    // Harvest breeding: the lamb exists before its placement, so the card offers to take it.
    const offer = advance(session, session.performRoundEnd(), isNurseryChoice)
    expect(offer.interaction.stateId === 'wait' && offer.interaction.playerIndex).toBe(0)
    expect(offer.state.players[0]!.resources.sheep).toBe(6)
    const options = sessionOptions(offer)
    expect(options.map((option) => option.value)).toContain('__skip__')
    expect(options.filter((option) => option.sourceCard === NURSERY && option.value !== '__skip__')).toHaveLength(1)
    expect(placeOption(offer, { sheep: 1 })!.effectPreview).toEqual({
      kind: 'resourceMovement', resources: { sheep: 1 }, from: { kind: 'player' }, to: { kind: 'card', cardId: NURSERY },
    })

    // The lamb leaves the supply: the farm holds the other five and nothing runs away.
    const placed = ok(session.resolveChoice(0, placeOption(offer, { sheep: 1 })!.value))
    expect(placed.state.players[0]!.resources.sheep).toBe(5)
    expect(nursery(placed)).toEqual({ sheep: 1 })
    const after = toWork(session, placed)
    expect(after.state.round).toBe(5)
    expect(after.state.players[0]!.resources.sheep).toBe(5)
    expect(after.state.players[0]!.pastures[0]).toMatchObject({ animalType: 'sheep', animalCount: 4 })
    expect(nursery(after)).toEqual({ sheep: 1 })
    expect(ownEvents(after, 'farm.animalBred').at(-1)).toMatchObject({ animals: { sheep: 1 }, source: 'harvest' })
    expect(ownEvents(after, 'farm.animalDiscarded')).toEqual([])
    for (const viewer of [after.state.players[0]!.id, after.state.players[1]!.id]) {
      expect(session.buildSyncPayload(after, [viewer]).state.players[0]!.cardStatePresentation[NURSERY]?.animalMarkers)
        .toEqual([{ animal: 'sheep', count: 1 }])
    }
    // Scoring counts the lamb, for the category and for Loom: 6 sheep, 6 / 3 = 2.
    expect(sheepScore(after)).toMatchObject({ quantity: 6 })
    expect(bonusFrom(after, LOOM)).toContainEqual(expect.objectContaining({ type: 'bonus', score: 2 }))
    // Scoring only reads a view: nothing is written back.
    expect(after.state.players[0]!.cardStates[NURSERY]?.extraData).not.toHaveProperty('animalCounts')
    expect(after.state.players[0]!.resources.sheep).toBe(5)
  })

  it('lets the newborn run away when the player declines', () => {
    const session = setup({ round: 4, harvest: true, configure: fullSheepFarm })
    const offer = advance(session, session.performRoundEnd(), isNurseryChoice)
    expect(offer.state.players[0]!.resources.sheep).toBe(6)
    const reorg = ok(session.resolveChoice(0, '__skip__'))
    expect(isReorg(reorg)).toBe(true)
    const after = toWork(session, reorg)
    expect(after.state.players[0]!.resources.sheep).toBe(5)
    expect(nursery(after)).toBeUndefined()
    expect(ownEvents(after, 'farm.animalDiscarded').at(-1)).toMatchObject({ animals: { sheep: 1 }, reason: 'noRoom' })
    expect(sheepScore(after)).toMatchObject({ quantity: 5 })
  })

  it('leaves the animals on the card out of counts during the game', () => {
    // Loom: in the field phase, 1/4/7 sheep give 1/2/3 food.
    const session = setup({ round: 4, harvest: true, configure: (_state, player) => {
      player.minorPlayed.push(LOOM)
      setPastures(player, [{ animal: 'sheep', count: 3 }])
      placeOnNursery(player, { sheep: 1 })
      player.resources.sheep = 3
    } })
    const after = toWork(session, session.performRoundEnd())
    expect(loomFood(after)).toBe(1)
    // At scoring the card's sheep counts again: 3 + 1 newborn + 1 on the card.
    expect(sheepScore(after)).toMatchObject({ quantity: 5 })
  })

  it('cannot cook the animals on the card or lay its horse down', () => {
    const session = createWorkSession({
      seed: 5701,
      options: { enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true },
      configure: (state) => {
        state.round = 5
        for (const player of state.players) {
          player.minorHand = ['__test_placeholder__']
          player.occupationHand = ['__test_placeholder__']
        }
        const player = state.players[0]!
        player.minorPlayed = [NURSERY, BOG_PONY]
        player.improvements = [FIREPLACE]
        takeMajorImprovementFromSupply(state, FIREPLACE)
        placeOnNursery(player, { sheep: 1, horse: 1 })
        player.cardStates[BOG_PONY] = { extraData: { lyingHorseCount: 0 } }
        player.houseAnimals = { '2-0': 'sheep' }
        player.resources.sheep = 1
        player.resources.horse = 0
      },
    })
    sessions.push(session)
    const idle = session.getState()
    expect(idle.interaction.anytimeActions.map((action) => action.id)).not.toContain(LIE_HORSE)
    assertRejectedUnchanged(session, () => session.takeAnytimeAction(0, LIE_HORSE))
    // Only the house sheep can be cooked: the largest batch offered is one sheep.
    const menu = ok(session.takeAnytimeAction(0, 'exchange'))
    const animalTrades = sessionOptions(menu).flatMap((option) => option.effectPreview?.kind === 'resourceExchange'
      ? [option.effectPreview.resourcesPaid ?? {}] : [])
      .filter((paid) => (paid.sheep ?? 0) > 0 || (paid.horse ?? 0) > 0)
    expect(animalTrades).toEqual([{ sheep: 1 }])
    expect(idle.scores[0]!.categories.find((category) => category.key === 'horses')).toMatchObject({ quantity: 1 })
  })

  it('takes only the newborn, never a housed animal or its card marker', () => {
    // Bog Pony: one of three horses lies down; the two standing ones breed.
    const session = createWorkSession({
      seed: 5701,
      options: { enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true },
      configure: (state) => {
        state.round = 4
        for (const player of state.players) {
          player.minorHand = ['__test_placeholder__']
          player.occupationHand = ['__test_placeholder__']
          player.resources.food = 20
          markAllWorkersUsed(state, player)
        }
        const player = state.players[0]!
        player.minorPlayed = [NURSERY, BOG_PONY]
        setPastures(player, [{ animal: 'horse', count: 3 }])
        player.resources.horse = 3
        player.cardStates[BOG_PONY] = { extraData: { lyingHorseCount: 1 } }
        for (const each of state.players) each.resources.fuel = 10
      },
    })
    sessions.push(session)
    const offer = advance(session, session.performRoundEnd(), isNurseryChoice)
    expect(offer.state.players[0]!.resources.horse).toBe(4)
    const placed = ok(session.resolveChoice(0, placeOption(offer, { horse: 1 })!.value))
    expect(placed.state.players[0]!.resources.horse).toBe(3)
    expect(placed.state.players[0]!.cardStates[BOG_PONY]?.extraData?.lyingHorseCount).toBe(1)
    const after = toWork(session, placed)
    expect(after.state.events.filter((event) => event.type === 'resource.moved' && event.sourceCardId === NURSERY))
      .toEqual([expect.objectContaining({ resources: { horse: 1 }, from: expect.objectContaining({ kind: 'player' }), to: expect.objectContaining({ kind: 'card', cardId: NURSERY }) })])
    expect(after.state.players[0]!.pastures[0]).toMatchObject({ animalType: 'horse', animalCount: 3 })
    expect(after.state.players[0]!.cardStates[BOG_PONY]?.extraData?.lyingHorseCount).toBe(1)
    expect(nursery(after)).toEqual({ horse: 1 })
    expect(after.state.events.filter((event) => event.type === 'resource.paid' && event.sourceCardId === NURSERY)).toEqual([])
  })

  it('does not use the animals on the card as breeding parents', () => {
    const session = setup({ round: 4, harvest: true, configure: (_state, player) => {
      setPastures(player, [{ animal: 'sheep', count: 1 }])
      placeOnNursery(player, { sheep: 1 })
      player.resources.sheep = 1
    } })
    const after = toWork(session, advance(session, session.performRoundEnd(), isNurseryChoice))
    expect(isNurseryChoice(after)).toBe(false)
    expect(after.state.round).toBe(5)
    expect(after.state.players[0]!.resources.sheep).toBe(1)
    expect(ownEvents(after, 'farm.animalBred')).toEqual([])
    expect(sheepScore(after)).toMatchObject({ quantity: 2 })
  })

  it('also takes a newborn from a breeding outside the harvest', () => {
    const session = setup({ round: 6, harvest: true, configure: (_state, player) => {
      player.minorPlayed.push(RAM)
      setPastures(player, [{ animal: 'sheep', count: 2 }, { animal: 'cattle', count: 1 }])
      player.houseAnimals = { '2-0': 'sheep' }
      player.resources.sheep = 3
      player.resources.cattle = 1
    } })
    const offer = advance(session, session.performRoundEnd(), isNurseryChoice)
    expect(offer.state.round).toBe(6)
    expect(offer.state.players[0]!.resources.sheep).toBe(4)
    const placed = ok(session.resolveChoice(0, placeOption(offer, { sheep: 1 })!.value))
    const after = toWork(session, placed)
    expect(after.state.round).toBe(7)
    expect(after.state.players[0]!.resources.sheep).toBe(3)
    expect(nursery(after)).toEqual({ sheep: 1 })
    expect(ownEvents(after, 'farm.animalBred').at(-1)).toMatchObject({ animals: { sheep: 1 }, source: 'cardEffect' })
    expect(ownEvents(after, 'farm.animalDiscarded')).toEqual([])
  })

  it('offers every combination of newborn species', () => {
    const session = setup({ round: 4, harvest: true, configure: (_state, player) => {
      setPastures(player, [{ animal: 'sheep', count: 2 }, { animal: 'boar', count: 2 }])
      player.houseAnimals = { '2-0': 'cattle' }
      player.resources.sheep = 2
      player.resources.boar = 2
      player.resources.cattle = 1
    } })
    const offer = advance(session, session.performRoundEnd(), isNurseryChoice)
    const moved = sessionOptions(offer).filter((option) => option.value !== '__skip__')
      .map((option) => option.effectPreview?.kind === 'resourceMovement' ? option.effectPreview.resources : null)
    expect(moved).toEqual([{ boar: 1 }, { sheep: 1 }, { sheep: 1, boar: 1 }])
    const after = toWork(session, ok(session.resolveChoice(0, placeOption(offer, { sheep: 1, boar: 1 })!.value)))
    expect(after.state.players[0]!.resources).toMatchObject({ sheep: 2, boar: 2, cattle: 1 })
    expect(nursery(after)).toEqual({ sheep: 1, boar: 1 })
    expect(after.scores[0]!.categories.filter((category) => ['sheeps', 'boars'].includes(category.key))
      .map((category) => category.quantity)).toEqual([3, 3])
  })

  it('counts the animals on the card for scores shared between players', () => {
    // Animal Reeve: 2 animals of each type are worth 1 bonus point; the card supplies the second cattle.
    const session = setup({ round: 5, harvest: false, configure: (_state, player) => {
      player.occupationPlayed = [REEVE]
      setPastures(player, [{ animal: 'sheep', count: 2 }, { animal: 'boar', count: 2 }])
      player.houseAnimals = { '2-0': 'cattle' }
      player.resources.sheep = 2
      player.resources.boar = 2
      player.resources.cattle = 1
      placeOnNursery(player, { cattle: 1 })
    } })
    expect(bonusFrom(session.getState(), REEVE)).toContainEqual(expect.objectContaining({ score: 1 }))
  })

  it('stays silent without its owner’s newborns', () => {
    const session = setup({ round: 4, harvest: true, configure: (state, player) => {
      setPastures(player, [{ animal: 'sheep', count: 1 }])
      player.resources.sheep = 1
      setPastures(state.players[1]!, [{ animal: 'sheep', count: 2 }])
      state.players[1]!.resources.sheep = 2
    } })
    const after = toWork(session, advance(session, session.performRoundEnd(), isNurseryChoice))
    expect(isNurseryChoice(after)).toBe(false)
    expect(after.state.players[1]!.resources.sheep).toBe(3)
    expect(nursery(after)).toBeUndefined()

    // An ordinary reorganization without newborns asks nothing either.
    expect(after.state.currentPlayerIndex).toBe(0)
    const reorg = ok(session.takeAction(0, 'sheep-market'))
    expect(isNurseryChoice(reorg)).toBe(false)
    expect(isReorg(reorg)).toBe(true)
  })
})

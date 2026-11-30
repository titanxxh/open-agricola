import { afterEach, describe, expect, it } from 'vitest'
import type { AnimalKey } from '../../shared/contract/animals'
import type { GameState, InteractionAnimalReorgZone, PlayerState } from '../../shared/contract/types'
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
const LIE_HORSE = 'M084-bog-pony-anytime'
const CARD_ZONE = `card:${NURSERY}`
const HOUSE = 'house:2-0'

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

/** Animals already on the card: its own record plus the zone storage the platform writes. */
function placeOnNursery(player: PlayerState, animals: Counts) {
  const types = Object.keys(animals)
  player.cardStates[NURSERY] = {
    extraData: {
      nursery: { ...animals },
      animalCounts: { ...animals },
      ...(types.length === 1 ? { animalType: types[0] } : {}),
    },
  }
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

const reorgZones = (response: SessionResponse): InteractionAnimalReorgZone[] =>
  response.interaction.stateId === 'wait' && response.interaction.request.kind === 'animal-reorg'
    ? response.interaction.request.zones : []

const zone = (response: SessionResponse, id: string) => reorgZones(response).find((entry) => entry.id === id)

const withCounts = (zones: InteractionAnimalReorgZone[], counts: Record<string, Counts>) =>
  zones.map((entry) => {
    const next = counts[entry.id]
    if (!next) return entry
    const types = Object.entries(next).filter(([, count]) => (count ?? 0) > 0)
    const animalCount = types.reduce((sum, [, count]) => sum + (count ?? 0), 0)
    return {
      ...entry,
      animalType: types.length === 1 ? types[0]![0] as AnimalKey : null,
      animalCount,
      ...(entry.zoneType === 'card' ? { animalCounts: Object.fromEntries(types) } : { animalCounts: undefined }),
    }
  })

const nursery = (response: SessionResponse) =>
  response.state.players[0]!.cardStates[NURSERY]?.extraData?.nursery
const sheepScore = (response: SessionResponse) =>
  response.scores[0]!.categories.find((category) => category.key === 'sheeps')
const bonusFrom = (response: SessionResponse, cardId: string) =>
  response.scores[0]!.categories.flatMap((category) => category.entries ?? [])
    .filter((entry) => 'cardId' in entry && entry.cardId === cardId)
const ownEvents = (response: SessionResponse, type: string) => response.state.events.filter((event) =>
  event.type === type && (event.targetPlayerId ?? event.actorPlayerId) === response.state.players[0]!.id)

describe('CWM057_AnimalNursery', () => {
  it('houses a newborn that finds no room on the farm, keeps it locked and counts it in scoring', () => {
    const session = setup({ round: 4, harvest: true, configure: (state, player) => {
      fullSheepFarm(state, player)
      player.minorPlayed.push(LOOM)
    } })

    // Harvest breeding: the newborn lamb exists before its placement, so the card offers its space.
    const offer = advance(session, session.performRoundEnd(), isNurseryChoice)
    expect(offer.interaction.stateId === 'wait' && offer.interaction.playerIndex).toBe(0)
    expect(offer.state.players[0]!.resources.sheep).toBe(6)
    const options = sessionOptions(offer)
    expect(options.map((option) => option.value)).toContain('__skip__')
    const place = options.filter((option) => option.sourceCard === NURSERY && option.value !== '__skip__')
    expect(place).toHaveLength(1)
    expect(place[0]!.effectPreview).toEqual({
      kind: 'resourceMovement', resources: { sheep: 1 }, from: { kind: 'player' }, to: { kind: 'card', cardId: NURSERY },
    })

    // The settling reorganization holds the card zone at its floor, already filled with the lamb.
    const reorg = ok(session.resolveChoice(0, place[0]!.value))
    expect(isReorg(reorg)).toBe(true)
    expect(nursery(reorg)).toEqual({ sheep: 1 })
    expect(zone(reorg, CARD_ZONE)).toMatchObject({
      capacity: 1, animalCount: 1, minimumAnimalCounts: { sheep: 1 }, allowedAnimalTypes: ['sheep'],
    })
    expect(zone(reorg, 'pasture-1')).toMatchObject({ animalType: 'sheep', animalCount: 4 })
    expect(zone(reorg, HOUSE)).toMatchObject({ animalType: 'sheep', animalCount: 1 })

    const settled = ok(session.resolveChoice(0, 'confirm', { zones: reorgZones(reorg) }))
    const after = toWork(session, settled)
    expect(after.state.round).toBe(5)
    expect(after.state.players[0]!.resources.sheep).toBe(6)
    expect(nursery(after)).toEqual({ sheep: 1 })
    expect(ownEvents(after, 'farm.animalBred').at(-1)).toMatchObject({ animals: { sheep: 1 }, source: 'harvest' })
    expect(ownEvents(after, 'farm.animalDiscarded')).toEqual([])
    // Base scoring and bonus-point cards see the lamb on the card: 6 sheep, Loom 6 / 3 = 2.
    expect(sheepScore(after)).toMatchObject({ quantity: 6 })
    expect(bonusFrom(after, LOOM)).toContainEqual(expect.objectContaining({ type: 'bonus', score: 2 }))
  })

  it('fills the card first even when the farm has room for the newborn', () => {
    const session = setup({ round: 4, harvest: true, configure: (_state, player) => {
      setPastures(player, [{ animal: 'sheep', count: 2 }])
      player.resources.sheep = 2
    } })
    const offer = advance(session, session.performRoundEnd(), isNurseryChoice)
    const place = sessionOptions(offer).find((option) => option.sourceCard === NURSERY && option.value !== '__skip__')!
    const reorg = ok(session.resolveChoice(0, place.value))
    expect(zone(reorg, CARD_ZONE)).toMatchObject({ animalCount: 1, minimumAnimalCounts: { sheep: 1 } })
    expect(zone(reorg, 'pasture-1')).toMatchObject({ animalType: 'sheep', animalCount: 2 })
    const after = toWork(session, ok(session.resolveChoice(0, 'confirm', { zones: reorgZones(reorg) })))
    expect(after.state.players[0]!.resources.sheep).toBe(3)
    expect(after.state.players[0]!.pastures[0]).toMatchObject({ animalCount: 2 })
    expect(nursery(after)).toEqual({ sheep: 1 })
  })

  it('lets the newborn run away when the player declines', () => {
    const session = setup({ round: 4, harvest: true, configure: fullSheepFarm })
    const offer = advance(session, session.performRoundEnd(), isNurseryChoice)
    expect(offer.state.players[0]!.resources.sheep).toBe(6)
    const reorg = ok(session.resolveChoice(0, '__skip__'))
    expect(isReorg(reorg)).toBe(true)
    expect(zone(reorg, CARD_ZONE)).toBeUndefined()
    expect(nursery(reorg)).toBeUndefined()

    const after = toWork(session, ok(session.resolveChoice(0, 'confirm', { zones: reorgZones(reorg) })))
    expect(after.state.players[0]!.resources.sheep).toBe(5)
    expect(ownEvents(after, 'farm.animalDiscarded').at(-1)).toMatchObject({ animals: { sheep: 1 }, reason: 'noRoom' })
  })

  it('never lets an animal leave the card in a later reorganization', () => {
    const session = setup({ round: 5, harvest: false, configure: (_state, player) => {
      setPastures(player, [{ animal: 'sheep', count: 2 }])
      player.houseAnimals = { '2-0': 'sheep' }
      placeOnNursery(player, { sheep: 1 })
      player.resources.sheep = 4
    } })
    const reorg = ok(session.takeAction(0, 'sheep-market'))
    expect(isNurseryChoice(reorg)).toBe(false)
    expect(isReorg(reorg)).toBe(true)
    expect(reorg.state.players[0]!.resources.sheep).toBe(5)
    expect(zone(reorg, CARD_ZONE)).toMatchObject({ animalCount: 1, minimumAnimalCounts: { sheep: 1 } })

    // The pasture has room for the animal on the card, but it may not move there.
    assertRejectedUnchanged(session, () => session.resolveChoice(0, 'confirm', {
      zones: withCounts(reorgZones(reorg), { [CARD_ZONE]: {}, 'pasture-1': { sheep: 4 }, [HOUSE]: { sheep: 1 } }),
    }))
    // Nor may it be released in place of another sheep.
    assertRejectedUnchanged(session, () => session.resolveChoice(0, 'confirm', {
      zones: withCounts(reorgZones(reorg), { [CARD_ZONE]: {}, 'pasture-1': { sheep: 3 }, [HOUSE]: { sheep: 1 } }),
    }))
    const kept = ok(session.resolveChoice(0, 'confirm', {
      zones: withCounts(reorgZones(reorg), { [CARD_ZONE]: { sheep: 1 }, 'pasture-1': { sheep: 3 }, [HOUSE]: { sheep: 1 } }),
    }))
    expect(kept.state.players[0]!.resources.sheep).toBe(5)
    expect(kept.state.players[0]!.pastures[0]).toMatchObject({ animalType: 'sheep', animalCount: 3 })
    expect(nursery(kept)).toEqual({ sheep: 1 })
  })

  it('cannot cook the animals on the card', () => {
    const session = setup({ round: 5, harvest: false, configure: (state, player) => {
      setPastures(player, [{ animal: 'sheep', count: 1 }])
      placeOnNursery(player, { sheep: 1 })
      player.resources.sheep = 2
      player.improvements = [FIREPLACE]
      takeMajorImprovementFromSupply(state, FIREPLACE)
    } })
    const cookSheep = () => {
      const menu = ok(session.takeAnytimeAction(0, 'exchange'))
      // The menu offers the largest batch; a bulk answer cooks a single sheep.
      const option = sessionOptions(menu).find((entry) => entry.value.startsWith('trade:') && !entry.disabled
        && entry.effectPreview?.kind === 'resourceExchange' && (entry.effectPreview.resourcesPaid?.sheep ?? 0) > 0)
      expect(option, JSON.stringify(sessionOptions(menu))).toBeDefined()
      return session.resolveChoice(0, `bulk:${option!.value.split(':')[1]}=1`)
    }
    const first = ok(cookSheep())
    expect(first.state.players[0]!.resources).toMatchObject({ sheep: 1, food: 22 })

    const second = cookSheep()
    expect(second.ok).toBe(false)
    expect(second.error).toBe('command would break a resource commitment')
    expect(second.state.players[0]!.resources).toMatchObject({ sheep: 1, food: 22 })
    expect(nursery(second)).toEqual({ sheep: 1 })
  })

  it('cannot lay a horse on the card down for fuel', () => {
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
        player.houseAnimals = { '2-0': 'horse' }
        placeOnNursery(player, { horse: 1 })
        player.cardStates[BOG_PONY] = { extraData: { lyingHorseCount: 0 } }
        player.resources.horse = 2
        player.resources.fuel = 0
      },
    })
    sessions.push(session)
    expect(session.getState().interaction.anytimeActions.map((action) => action.id)).toContain(LIE_HORSE)

    // The house horse lies down; the horse on the card may not.
    const laid = ok(session.takeAnytimeAction(0, LIE_HORSE))
    expect(laid.state.players[0]!.resources).toMatchObject({ horse: 2, fuel: 2 })
    expect(laid.state.players[0]!.cardStates[BOG_PONY]?.extraData?.lyingHorseCount).toBe(1)
    expect(laid.interaction.anytimeActions.map((action) => action.id)).not.toContain(LIE_HORSE)
    assertRejectedUnchanged(session, () => session.takeAnytimeAction(0, LIE_HORSE))
    expect(nursery(laid)).toEqual({ horse: 1 })
  })

  it('does not use the animals on the card as breeding parents', () => {
    const session = setup({ round: 4, harvest: true, configure: (_state, player) => {
      setPastures(player, [{ animal: 'sheep', count: 1 }])
      placeOnNursery(player, { sheep: 1 })
      player.resources.sheep = 2
    } })
    const after = toWork(session, advance(session, session.performRoundEnd(), isNurseryChoice))
    expect(isNurseryChoice(after)).toBe(false)
    expect(after.state.round).toBe(5)
    expect(after.state.players[0]!.resources.sheep).toBe(2)
    expect(ownEvents(after, 'farm.animalBred')).toEqual([])
  })

  it('keeps the animals on the card while two other sheep breed', () => {
    const session = setup({ round: 4, harvest: true, configure: (_state, player) => {
      setPastures(player, [{ animal: 'sheep', count: 2 }])
      placeOnNursery(player, { sheep: 1 })
      player.resources.sheep = 3
    } })
    const offer = advance(session, session.performRoundEnd(), isNurseryChoice)
    expect(offer.state.players[0]!.resources.sheep).toBe(4)
    const reorg = ok(session.resolveChoice(0, '__skip__'))
    expect(zone(reorg, CARD_ZONE)).toMatchObject({ capacity: 1, animalCount: 1, minimumAnimalCounts: { sheep: 1 } })
    expect(zone(reorg, 'pasture-1')).toMatchObject({ animalCount: 3 })
    const after = toWork(session, ok(session.resolveChoice(0, 'confirm', { zones: reorgZones(reorg) })))
    expect(after.state.players[0]!.resources.sheep).toBe(4)
    expect(nursery(after)).toEqual({ sheep: 1 })
    expect(ownEvents(after, 'farm.animalDiscarded')).toEqual([])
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
    const place = sessionOptions(offer).find((option) => option.sourceCard === NURSERY && option.value !== '__skip__')!
    const reorg = ok(session.resolveChoice(0, place.value))
    expect(zone(reorg, CARD_ZONE)).toMatchObject({ animalCount: 1, minimumAnimalCounts: { sheep: 1 } })
    const after = toWork(session, ok(session.resolveChoice(0, 'confirm', { zones: reorgZones(reorg) })))
    expect(after.state.round).toBe(7)
    expect(after.state.players[0]!.resources.sheep).toBe(4)
    expect(nursery(after)).toEqual({ sheep: 1 })
    expect(ownEvents(after, 'farm.animalBred').at(-1)).toMatchObject({ animals: { sheep: 1 }, source: 'cardEffect' })
  })

  it('offers every combination of newborn species and holds a mix', () => {
    const session = setup({ round: 4, harvest: true, configure: (_state, player) => {
      setPastures(player, [{ animal: 'sheep', count: 2 }, { animal: 'boar', count: 2 }])
      player.houseAnimals = { '2-0': 'cattle' }
      player.resources.sheep = 2
      player.resources.boar = 2
      player.resources.cattle = 1
    } })
    const offer = advance(session, session.performRoundEnd(), isNurseryChoice)
    const options = sessionOptions(offer).filter((option) => option.value !== '__skip__')
    const moved = options.map((option) => option.effectPreview?.kind === 'resourceMovement' ? option.effectPreview.resources : null)
    expect(moved).toEqual([{ boar: 1 }, { sheep: 1 }, { sheep: 1, boar: 1 }])
    const reorg = ok(session.resolveChoice(0, options[2]!.value))
    expect(zone(reorg, CARD_ZONE)).toMatchObject({
      capacity: 2, animalCount: 2, animalCounts: { sheep: 1, boar: 1 }, minimumAnimalCounts: { sheep: 1, boar: 1 },
    })
    const after = toWork(session, ok(session.resolveChoice(0, 'confirm', { zones: reorgZones(reorg) })))
    expect(after.state.players[0]!.resources).toMatchObject({ sheep: 3, boar: 3, cattle: 1 })
    expect(nursery(after)).toEqual({ sheep: 1, boar: 1 })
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
    expect(zone(reorg, CARD_ZONE)).toBeUndefined()
  })
})

import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState, Resource } from '../../shared/contract/types'
import type { InitialStateOptions } from '../../shared/session/state-bootstrap'
import { recordRoundPlacement } from '../../shared/cards/helpers/round-placement'
import { eventsToLogEntries } from '../../shared/events/log-mapper'
import { markAllWorkersUsed, setActiveWorkerCount, setWorkersAtHome } from '../../shared/domain/player'
import { addWorkerRef } from '../../shared/domain/space'
import { createIrrigationGame, irrigationVariants } from './_helpers/irrigation-fixtures'
import { createWorkSession, forkSession, revealRoundSpaces } from './_helpers/session-fixtures'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const track = (session: GameSession) => {
  sessions.push(session)
  return session
}
const game = (configure: (state: GameState, player: PlayerState) => void, options: InitialStateOptions = {}) =>
  track(createIrrigationGame(configure, options))

const space = (state: GameState, id: string) => state.actionSpaces.find(entry => entry.id === id)!
const occupy = (state: GameState, seat: number, id: string, worker = 0) => {
  const player = state.players[seat]!
  const person = player.workers[worker]!
  person.location = { type: 'actionSpace', spaceId: id }
  addWorkerRef(space(state, id), player.id, person.id)
  recordRoundPlacement(player, id, person.id)
}
const minorDeck = (state: GameState, ...ids: string[]) => {
  state.ordinaryCardDecks.minor = ids
}
const hands = (session: GameSession) => session.state.players.map(player => player.minorHand)
const added = (session: GameSession, before: readonly string[][]) =>
  hands(session).map((hand, seat) => hand.filter(card => !before[seat]!.includes(card)))

const entry = (response: SessionResponse) => {
  expect(response.ok, response.error).toBe(true)
  if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'choice') throw new Error('expected a choice')
  return { promptKey: response.interaction.promptKey, values: response.interaction.request.options.map(({ value }) => value) }
}
const drink = (session: GameSession, seat: number, id: string) => {
  const opened = entry(session.takeAction(seat, id))
  expect(opened).toEqual({ promptKey: 'ui.interactionOccupiedSpaceEntry', values: [`with-cider:${id}`] })
  return session.resolveChoice(seat, `with-cider:${id}`)
}
const collected = (session: GameSession) => session.state.events.flatMap(event =>
  event.type === 'resource.moved' && event.reason === 'collect' ? [[event.from.kind, event.resources]] : [])
const passTurn = (session: GameSession) => {
  const { interaction } = session.getState()
  if (interaction.stateId !== 'wait') return
  expect(interaction.request.kind).toBe('confirm-next-player')
  expect(session.resolveChoice(interaction.playerIndex, 'confirm').ok).toBe(true)
}
const occupants = (session: GameSession, id: string) => space(session.state, id).takenBy.map(({ playerId }) => playerId)

describe.each(irrigationVariants)('drinking cider with a friend: %s', (_name, options) => {
  it('joins another person, pays 1 cider and gives each player 1 minor improvement', () => {
    const session = game(state => {
      occupy(state, 1, 'day-laborer')
      minorDeck(state, 'A004_Baseboards', 'A005_ClayEmbankment', 'A006_StorageBarn')
    }, options)
    const before = hands(session).map(hand => [...hand])
    const food = session.state.players[0]!.resources.food
    expect(session.getState().actionAvailability?.['day-laborer']).toBe(true)
    const opened = entry(session.takeAction(0, 'day-laborer'))
    expect(opened).toEqual({ promptKey: 'ui.interactionOccupiedSpaceEntry', values: ['with-cider:day-laborer'] })
    expect(occupants(session, 'day-laborer')).toHaveLength(1)
    expect(session.state.players[0]!.resources.cider).toBe(1)

    const joined = session.resolveChoice(0, 'with-cider:day-laborer')
    expect(joined.ok, joined.error).toBe(true)
    expect(joined.interaction).toMatchObject({ request: { kind: 'confirm-next-player', nextPlayerIndex: 1 } })
    expect(occupants(session, 'day-laborer')).toHaveLength(2)
    expect(session.state.players[0]!.resources).toMatchObject({ cider: 0, food: food + 2 })
    expect(session.state.players[1]!.resources.cider).toBe(1)
    expect(added(session, before).map(cards => cards.length)).toEqual([1, 1])
    expect(session.state.ordinaryCardDecks.minor).toHaveLength(1)
    expect(eventsToLogEntries(session.state.events, { playerNames: {} }).filter(({ key }) => key === 'log.drinkWithFriend')).toHaveLength(1)
    expect(session.undoAction().ok).toBe(false)
  })

  it('draws only 1 card on a space with an own person', () => {
    const session = game(state => {
      occupy(state, 0, 'day-laborer')
      minorDeck(state, 'A004_Baseboards', 'A005_ClayEmbankment')
    }, options)
    const before = hands(session).map(hand => [...hand])
    const joined = drink(session, 0, 'day-laborer')
    expect(joined.ok, joined.error).toBe(true)
    expect(added(session, before).map(cards => cards.length)).toEqual([1, 0])
    expect(eventsToLogEntries(session.state.events, { playerNames: {} }).filter(({ key }) => key === 'log.drinkAlone')).toHaveLength(1)
  })

  it('adds the printed goods from the supply to an accumulation space', () => {
    const session = game(state => {
      occupy(state, 1, 'forest')
      space(state, 'forest').resources.wood = 0
      occupy(state, 1, 'clay-pit', 1)
      space(state, 'clay-pit').resources.clay = 2
      state.players[0]!.resources.cider = 2
    }, options)
    const { wood, clay } = session.state.players[0]!.resources
    const printed = { wood: space(session.state, 'forest').gainPerRound.wood!, clay: space(session.state, 'clay-pit').gainPerRound.clay! }
    expect(drink(session, 0, 'forest').ok).toBe(true)
    expect(session.state.players[0]!.resources.wood).toBe(wood + printed.wood)
    expect(eventsToLogEntries(session.state.events, { playerNames: {} })).toContainEqual(expect.objectContaining({
      key: 'log.actionDetail', params: expect.objectContaining({ action: 'forest', detailParts: { gains: { wood: printed.wood } } }),
    }))
    expect(space(session.state, 'forest').resources.wood).toBe(0)
    passTurn(session)
    expect(drink(session, 0, 'clay-pit').ok).toBe(true)
    expect(session.state.players[0]!.resources.clay).toBe(clay + 2 + printed.clay)
    expect(space(session.state, 'clay-pit').resources.clay).toBe(0)
    expect(collected(session)).toEqual([['supply', { wood: printed.wood }], ['actionSpace', { clay: 2 }], ['supply', { clay: printed.clay }]])
  })

  it('keeps the next preparation unchanged', () => {
    const play = (withCider: boolean) => {
      const session = game(state => {
        occupy(state, 1, 'forest')
        space(state, 'forest').resources.wood = 0
        if (!withCider) state.players[0]!.resources.cider = 0
      }, options)
      if (withCider) expect(drink(session, 0, 'forest').ok).toBe(true)
      passTurn(session)
      session.state.players.forEach(player => markAllWorkersUsed(session.state, player))
      const ended = session.performRoundEnd()
      expect(ended.ok, ended.error).toBe(true)
      return space(session.state, 'forest').resources.wood
    }
    expect(play(true)).toBe(play(false))
  })

  it.each([
    ['no cider', 'day-laborer', (state: GameState) => { state.players[0]!.resources.cider = 0 }],
    ['two people', 'day-laborer', (state: GameState) => occupy(state, 1, 'day-laborer', 1)],
    ['Meeting Place', 'meeting-place', () => {}],
  ])('stays closed: %s', (_case, id, prepare) => {
    const session = game(state => {
      occupy(state, 1, id)
      prepare(state)
    }, options)
    expect(session.getState().actionAvailability?.[id]).toBe(false)
    expect(session.takeAction(0, id).ok).toBe(false)
    expect(occupants(session, id)).not.toContain(session.state.players[0]!.id)
  })

  it('stays closed on Wish for Children', () => {
    const session = game((state, player) => {
      state.round = 6
      revealRoundSpaces(state, 'wish-children')
      player.roomTiles.push({ row: 0, col: 0 })
      player.rooms = player.roomTiles.length
      occupy(state, 1, 'wish-children')
    }, options)
    expect(session.takeAction(0, 'wish-children').ok).toBe(false)
  })

  it('refuses a space whose action cannot be carried out without the cider', () => {
    const session = game(state => {
      occupy(state, 1, 'fruit-utilization')
    }, options)
    expect(session.takeAction(0, 'fruit-utilization').ok).toBe(false)
  })

  it('restores an open choice and undoes the entry before the cards are drawn', () => {
    const session = game(state => occupy(state, 1, 'day-laborer'), options)
    entry(session.takeAction(0, 'day-laborer'))
    const restored = track(forkSession(session))
    expect(entry(restored.getState()).values).toEqual(['with-cider:day-laborer'])
    expect(restored.resolveChoice(0, 'with-cider:day-laborer').ok).toBe(true)
    expect(occupants(restored, 'day-laborer')).toHaveLength(2)

    const undone = session.undoAction()
    expect(undone.ok, undone.error).toBe(true)
    expect(undone.interaction.stateId).toBe('idle')
    expect(occupants(session, 'day-laborer')).toHaveLength(1)
    expect(session.takeAction(0, 'fishing').ok).toBe(true)
  })

  it.each([
    [['A004_Baseboards', 'A005_ClayEmbankment'], [1, 1], 'log.drinkWithFriend'],
    [['A004_Baseboards'], [1, 0], 'log.drinkWithFriendOneCard'],
    [[], [0, 0], 'log.drinkWithFriendNoCard'],
  ])('draws and logs as many cards as the deck still has: %j', (deck, drawn, logKey) => {
    const session = game(state => {
      occupy(state, 1, 'day-laborer')
      minorDeck(state, ...deck)
    }, options)
    const before = hands(session).map(hand => [...hand])
    expect(drink(session, 0, 'day-laborer').ok).toBe(true)
    expect(added(session, before).map(cards => cards.length)).toEqual(drawn)
    const drinks = eventsToLogEntries(session.state.events, { playerNames: {} }).filter(({ key }) => key.startsWith('log.drink'))
    expect(drinks).toMatchObject([{ key: logKey, playerId: 'p1', playerRefs: { friend: 'p2' } }])
  })

  it('sows in a watered pasture after the cards are drawn, and refuses a dry one before the cider is paid', () => {
    const pastureGame = (tiles: { row: number; col: number }[]) => game((state, player) => {
      revealRoundSpaces(state, 'grain-utilization')
      occupy(state, 1, 'grain-utilization')
      player.minorPlayed = ['B072_LoveforAgriculture']
      player.pastures.push({ id: 'pasture', tiles, animalType: null, animalCount: 0 })
      Object.assign(player.resources, { grain: 1, cider: 1 })
    }, options)
    const dry = pastureGame([{ row: 0, col: 1 }, { row: 0, col: 2 }])
    const hand = [...hands(dry)[0]!]
    expect(dry.takeAction(0, 'grain-utilization').ok).toBe(false)
    expect(dry.state.players[0]).toMatchObject({ minorHand: hand, resources: { grain: 1, cider: 1 } })

    const joined = pastureGame([{ row: 0, col: 3 }, { row: 0, col: 4 }])
    expect(drink(joined, 0, 'grain-utilization').ok).toBe(true)
    const session = track(forkSession(joined))
    let response = session.getState()
    if (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'choice') {
      response = session.resolveChoice(0, response.interaction.request.options.find(({ value }) => value.includes('sow'))!.value)
    }
    expect(response.interaction).toMatchObject({ request: { farm: { farmType: 'sow', selectableFields: [{ tile: { row: 0, col: 3 } }] } } })
    const sown = session.commitSelectionChoice(0, { crops: [{ row: 0, col: 3, crop: 'grain' }] })
    expect(sown.ok, sown.error).toBe(true)
    expect(session.state.players[0]!.resources).toMatchObject({ grain: 0, cider: 0 })
  })

  it.each([[0, 6], [1, 8]])('doubles the printed goods as well for F151_SundayWorker (%i wood left on the space)', (left, wood) => {
    const session = game((state, player) => {
      state.round = 7
      occupy(state, 1, 'forest')
      space(state, 'forest').resources.wood = left
      player.occupationPlayed = ['F151_SundayWorker']
      Object.assign(player.resources, { wood: 0, cider: 1 })
    }, options)
    const food = session.state.players[0]!.resources.food
    let response = drink(session, 0, 'forest')
    expect(entry(response).values).toContain('__skip__')
    response = session.resolveChoice(0, entry(response).values.find(value => value !== '__skip__')!)
    expect(response.ok, response.error).toBe(true)
    expect(session.state.players[0]!.resources).toMatchObject({ wood, food: food - 1 })
    expect(space(session.state, 'forest').resources.wood).toBe(0)
  })
})

it('keeps occupied spaces closed without Irrigation', () => {
  const session = track(createWorkSession({ configure: state => {
    state.players[0]!.resources.cider = 1
    occupy(state, 1, 'day-laborer')
  } }))
  expect(session.takeAction(0, 'day-laborer').ok).toBe(false)
})

describe('drinking cider together with cards that open occupied spaces', () => {
  const uses = (card: string) => (state: GameState, player: PlayerState) => {
    state.round = 14
    player.occupationPlayed.push(card)
    player.cardStates[card] = { counters: { uses: 1 } }
  }
  const cards: [string, string, (state: GameState, player: PlayerState) => void, (player: PlayerState) => unknown][] = [
    ['F129_Diplomat', 'day-laborer', uses('F129_Diplomat'), player => player.cardStates.F129_Diplomat?.counters?.uses],
    ['CWM016_Diplomat', 'day-laborer', uses('CWM016_Diplomat'), player => player.cardStates.CWM016_Diplomat?.counters?.uses],
    ['G150_Rogue', 'day-laborer', (_state, player) => {
      player.occupationPlayed.push('G150_Rogue')
    }, player => player.cardStates.G150_Rogue?.extraData?.usedRound],
    ['H025_Dismissal', 'day-laborer', (_state, player) => {
      player.minorPlayed.push('H025_Dismissal')
    }, player => player.minorPlayed.includes('H025_Dismissal')],
  ]

  it.each(cards)('lets the player choose between %s and cider', (_card, id, prepare, price) => {
    const session = game((state, player) => {
      prepare(state, player)
      occupy(state, 1, id)
    })
    const fork = track(forkSession(session))
    const unspent = price(session.state.players[0]!)
    const before = hands(session).map(hand => [...hand])
    expect(entry(session.takeAction(0, id)).values).toEqual([`allow-occupied:${id}`, `with-cider:${id}`])
    expect(session.resolveChoice(0, `with-cider:${id}`).ok).toBe(true)
    expect(price(session.state.players[0]!)).toEqual(unspent)
    expect(session.state.players[0]!.resources.cider).toBe(0)
    expect(added(session, before).map(drawn => drawn.length)).toEqual([1, 1])

    entry(fork.takeAction(0, id))
    expect(fork.resolveChoice(0, `allow-occupied:${id}`).ok).toBe(true)
    expect(price(fork.state.players[0]!)).not.toEqual(unspent)
    expect(fork.state.players[0]!.resources.cider).toBe(1)
    expect(occupants(fork, id)).toHaveLength(2)
  })

  it('collects the remaining and the printed animals with F148_Cowboy after paying cider', () => {
    const session = game((state, player) => {
      state.round = 4
      revealRoundSpaces(state, 'sheep-market')
      player.occupationPlayed.push('F148_Cowboy')
      space(state, 'sheep-market').resources.sheep = 2
      occupy(state, 1, 'sheep-market')
    })
    entry(session.takeAction(0, 'sheep-market'))
    const { values } = entry(session.resolveChoice(0, 'with-cider:sheep-market'))
    expect(values).toHaveLength(2)
    const joined = session.resolveChoice(0, values[1]!)
    const zones = joined.interaction.stateId === 'wait' && joined.interaction.request.kind === 'animal-reorg'
      ? joined.interaction.request.zones : []
    const sheep = (type: string, animalCount: number) => (
      { ...zones.find(({ zoneType }) => zoneType === type)!, animalType: 'sheep' as const, animalCount, animalCounts: { sheep: animalCount } })
    const kept = session.resolveChoice(0, 'confirm', { zones: [sheep('house', 1), sheep('card', 2)] })
    expect(kept.ok, kept.error).toBe(true)
    expect(collected(session)).toEqual([['actionSpace', { sheep: 2 }], ['supply', { sheep: 1 }]])
    expect(space(session.state, 'sheep-market').resources.sheep).toBe(0)
  })

  type Reaction = { on: string; zone?: 'minorPlayed'; prepare?: (player: PlayerState, state: GameState) => void
    gains?: Partial<Resource>; offers?: true; then?: (session: GameSession) => void }
  const bonusPoints = (card: string) => (session: GameSession) =>
    expect(session.state.players[0]!.cardStates[card]?.counters?.bonusVp).toBe(1)
  const reactions: Record<string, Reaction> = {
    E077_Mattock: { on: 'reed-bank', zone: 'minorPlayed', gains: { clay: 1 } },
    F107_Wheedler: { on: 'fishing', gains: { food: 1 } },
    E118_KindlingGatherer: { on: 'fishing', gains: { wood: 1 } },
    G033_CandyRoom: { on: 'fishing', zone: 'minorPlayed', then: bonusPoints('G033_CandyRoom') },
    E033_BeaverColony: { on: 'reed-bank', zone: 'minorPlayed', then: bonusPoints('E033_BeaverColony') },
    G040_HeavyCart: { on: 'forest', zone: 'minorPlayed', gains: { wood: 1 } },
    C052_HuntsmansHat: { on: 'pig-market', zone: 'minorPlayed', gains: { food: 1 } },
    F146_SculptorsSon: { on: 'forest', gains: { wood: 2 }, prepare: player => { player.improvements = ['Major_Joinery'] } },
    H157_Dancer: { on: 'traveling-players', gains: { food: 3 } },
    E047_SyrupTap: { on: 'forest', zone: 'minorPlayed', then: session =>
      expect(session.state.futureMeeples).toEqual([expect.objectContaining({ cardId: 'E047_SyrupTap', resources: { food: 1 } })]) },
    H103_Pieceworker: { on: 'forest', offers: true },
    CWM043_ResourceLender: { on: 'forest', offers: true },
    C169_FastMason: { on: 'clay-pit', offers: true, prepare: player => { player.resources.clay = 2 } },
    G154_SealTrainer: { on: 'fishing', offers: true },
    CWM081_FishPond: { on: 'fishing', zone: 'minorPlayed', offers: true },
    CFL054_ChansonSinger: { on: 'traveling-players', offers: true },
    H163_StrongMan: { on: 'traveling-players', offers: true },
    B015_CarpentersBench: { on: 'forest', zone: 'minorPlayed', offers: true },
  }

  const joinEmptied = (card: string, { on, zone = 'occupationPlayed', prepare }: Reaction, left: Partial<Resource> = {}) => {
    const session = game((state, player) => {
      state.round = 12
      if (!space(state, on)) revealRoundSpaces(state, on)
      Object.assign(player, { occupationPlayed: [], minorPlayed: [], improvements: [], cardStates: {} })
      player[zone] = [card]
      prepare?.(player, state)
      Object.assign(space(state, on).resources, Object.fromEntries(Object.keys(space(state, on).gainPerRound).map(key => [key, 0])), left)
      occupy(state, 1, on)
    }, { playerCount: 4 })
    const before = { ...session.state.players[0]!.resources }
    const printed = space(session.state, on).gainPerRound
    const joined = drink(session, 0, on)
    expect(joined.ok, joined.error).toBe(true)
    if (joined.interaction.stateId === 'wait' && joined.interaction.request.kind === 'animal-reorg') {
      expect(session.resolveChoice(0, 'confirm', { zones: joined.interaction.request.zones }).ok).toBe(true)
    }
    return { session, joined, before, printed }
  }

  it.each(Object.entries(reactions))('counts the printed goods for %s', (card, reaction) => {
    const { session, joined, before, printed } = joinEmptied(card, reaction)
    if (reaction.offers) expect(joined.interaction).toMatchObject({ stateId: 'wait', sourceCard: card })
    const { resources } = session.state.players[0]!
    for (const key of ['wood', 'clay', 'reed', 'food', 'boar'] as const) {
      expect([key, resources[key]]).toEqual([key, before[key] + (printed[key] ?? 0) + (reaction.gains?.[key] ?? 0)])
    }
    reaction.then?.(session)
  })

  it.each([
    ['B162_ForestClearer', 'forest', { wood: 2 }, { wood: 1, food: 1 }],
    ['D146_Porter', 'forest', { wood: 2 }, {}],
    ['CFL033_Sculptor', 'clay-pit', {}, {}],
  ] as const)('counts only what lay on the space for %s', (card, on, left, gains) => {
    const { session, before, printed } = joinEmptied(card, { on }, left)
    const { resources } = session.state.players[0]!
    for (const key of ['wood', 'clay', 'food'] as const) {
      const amount = (goods: Partial<Resource>) => goods[key] ?? 0
      expect([key, resources[key]]).toEqual([key, before[key] + amount(printed) + amount(left) + amount(gains)])
    }
  })

  it('keeps the use of A130_MummysBoy', () => {
    const card = 'A130_MummysBoy'
    const session = game((state, player) => {
      player.occupationPlayed.push(card)
      setActiveWorkerCount(player, 3)
      setWorkersAtHome(state, player, 3)
      occupy(state, 0, 'fishing')
      occupy(state, 0, 'day-laborer', 1)
    })
    expect(entry(session.takeAction(0, 'day-laborer')).values).toEqual(['allow-occupied:day-laborer', 'with-cider:day-laborer'])
    expect(session.resolveChoice(0, 'with-cider:day-laborer').ok).toBe(true)
    expect(session.state.players[0]!.cardStates[card]?.flagged ?? false).toBe(false)
  })

  it.each([['with-cider', false], ['allow-occupied', true]] as const)('spends A130_MummysBoy for its own entry only, also when A129_Swagman moves the person on: %s', (entryKind, spent) => {
    const card = 'A130_MummysBoy'
    const session = game((state, player) => {
      player.occupationPlayed.push(card, 'A129_Swagman')
      setActiveWorkerCount(player, 3)
      setWorkersAtHome(state, player, 3)
      Object.assign(player.resources, { wood: 4, reed: 0 })
      occupy(state, 0, 'fishing')
      occupy(state, 0, 'farm-expansion', 1)
    })
    expect(entry(session.takeAction(0, 'farm-expansion')).values).toEqual(['allow-occupied:farm-expansion', 'with-cider:farm-expansion'])
    const opened = session.resolveChoice(0, `${entryKind}:farm-expansion`)
    expect(opened.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'farm-select', farm: { farmType: 'stable' } } })
    const built = session.commitSelectionChoice(0, { stables: [{ row: 0, col: 4 }] })
    const jump = entry(built).values.find(value => value !== '__skip__')!
    const moved = session.resolveChoice(0, jump)
    expect(moved.ok, moved.error).toBe(true)
    expect(moved.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
    expect(occupants(session, 'grain-seeds')).toEqual(['p1'])
    expect(session.state.players[0]!.resources).toMatchObject({ grain: 1, cider: spent ? 1 : 0 })
    expect(session.state.players[0]!.cardStates[card]?.flagged ?? false).toBe(spent)
  })
})

import { afterEach, describe, expect, it } from 'vitest'
import { buildSyncPayload, createSyncPayloadBatch } from '../../shared/session/sync-payload'
import type { GameState, PlayerState } from '../../shared/contract/types'
import type { GameSession } from '../game/authoritative-session'
import { readWorkPhaseTally } from '../../shared/cards/helpers/work-phase-tally'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { cardSession, disposeCardSessions, ok, settle, stock, type SingleCardSetup } from './_helpers/single-card-session'
import { normalizeRandomIds } from './_helpers/random-ids'
import { commit, finishRound, goodsFrom, option, turn, wholeRound, type Answer } from './_helpers/whole-round'

const PIPE = 'A053_Claypipe'
const GATHERERS = 'F117_WoodGatherers'
const LUMBER = 'E076_LumberPile'
const HORSE = 'A048_ShavingHorse'
const MOONSHINE = 'B003_Moonshine'
const CLEANER = 'C094_StableCleaner'
afterEach(disposeCardSessions)

const round = (configure: (player: PlayerState, state: GameState) => void, setup: SingleCardSetup = {}) =>
  wholeRound({ round: 5, ...setup }, (player, state) => {
    for (const seat of state.players) {
      seat.pastures = []
      seat.resources.food = 20
    }
    configure(player, state)
  })
const seenBy = (session: GameSession, seat: number) => normalizeRandomIds(JSON.parse(JSON.stringify(
  createSyncPayloadBatch(session)(session.getState(), [session.state.players[seat]!.id]),
  (key, value) => key === 'projectionHash' ? undefined : value,
)))
const tally = (session: GameSession, cardId: string, seat = 0) =>
  readWorkPhaseTally(session.state, session.state.players[seat]!, cardId)
const stables = [{ row: 0, col: 2 }, { row: 0, col: 3 }, { row: 0, col: 4 }]
const room = [option('actions.construct.name'), commit({ rooms: [{ row: 0, col: 0 }] })]
const choose = (value: string): Answer => ({ playerIndex }, session) => session.resolveChoice(playerIndex, value)
const firstOffer: Answer = ({ playerIndex, request }, session) =>
  session.resolveChoice(playerIndex, request.options!.find(entry => entry.value !== '__skip__')!.value)
const playLumberPile = (session: GameSession) => turn(session, 0, 'meeting-place',
  option('actions.improvement.name'), firstOffer, commit({ positions: stables }))

describe('Claypipe counts from the hand', () => {
  it('counts Lumber Pile wood gained while still in hand and pays after it is played', () => {
    const session = round(player => {
      player.minorHand = [PIPE, LUMBER]
      player.stableTiles = structuredClone(stables)
      player.resources.clay = 1
      player.occupationPlayed = []
    })
    turn(session, 0, 'meeting-place', option('actions.improvement.name'), choose(LUMBER), firstOffer, commit({ positions: stables }))
    expect(session.state.players[0]!.resources.wood).toBe(9)
    expect(goodsFrom(session.getState(), LUMBER)).toEqual([{ wood: 9 }])
    expect(tally(session, PIPE)).toBe(9)
    const state = session.state
    state.actionSpaces.find(space => space.id === 'meeting-place')!.takenBy = []
    session.loadState(state)
    turn(session, 1, 'day-laborer')
    turn(session, 0, 'meeting-place', option('actions.improvement.name'))
    expect(session.state.players[0]!.minorPlayed).toContain(PIPE)
    expect(session.state.players[0]!.cardStates[PIPE]?.infobox).toBe('9 / 7')
    expect(goodsFrom(finishRound(session), PIPE)).toEqual([{ food: 2 }])
  })

  it('keeps the tally of a card in hand hidden from the opponent', () => {
    const session = round((player, state) => {
      player.minorHand = [PIPE]
      player.occupationHand = [GATHERERS]
      Object.assign(player.resources, { wood: 5, reed: 2 })
      stock(state, 'forest', { wood: 6 })
    })
    const gained = session.state.actionSpaces.find(space => space.id === 'forest')!.resources.wood
    turn(session, 0, 'forest')
    turn(session, 1, 'day-laborer')
    ok(session.takeAction(0, 'farm-expansion'))
    const menu = session.getState()
    if (menu.interaction.stateId !== 'wait') throw new Error('no farm expansion menu')
    ok(room[0]!(menu.interaction, session))
    const building = session.getState()
    if (building.interaction.stateId !== 'wait') throw new Error('no room selection')
    const stablesOffer = ok(room[1]!(building.interaction, session))
    expect(stablesOffer.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'choice' } })
    expect(stablesOffer.interaction.stateId === 'wait' && stablesOffer.interaction.sourceCard).toBeUndefined()
    expect(tally(session, PIPE)).toBe(gained)
    expect(tally(session, GATHERERS)).toBe(5)
    expect(session.state.players[0]!.cardStates[PIPE]?.infobox).toBeUndefined()
    const payload = buildSyncPayload(session, stablesOffer, [session.state.players[1]!.id])
    expect(JSON.stringify(payload)).not.toMatch(/A053_Claypipe|F117_WoodGatherers|workPhaseTally/)
  })

  it('counts building resources another player gives', () => {
    const session = round((player, state) => {
      player.minorPlayed = [PIPE]
      state.players[1]!.occupationPlayed = ['A159_JoineroftheSea']
      state.players[1]!.resources.wood = 1
      stock(state, 'reed-bank', { reed: 6 })
    })
    turn(session, 0, 'reed-bank', firstOffer)
    expect(session.state.players[0]!.resources).toMatchObject({ reed: 7, wood: 1 })
    expect(session.state.players[0]!.cardStates[PIPE]?.infobox).toBe('8 / 7')
    expect(goodsFrom(finishRound(session), PIPE)).toEqual([{ food: 2 }])
  })

  it('counts a follow-up gain in the same action once', () => {
    const session = round((player, state) => {
      player.minorPlayed = [PIPE]
      player.occupationPlayed = ['D176_Woodshacker']
      stock(state, 'forest', { wood: 5 })
    })
    const gained = session.state.actionSpaces.find(space => space.id === 'forest')!.resources.wood + 1
    turn(session, 0, 'forest')
    expect(session.state.players[0]!.cardStates[PIPE]?.infobox).toBe(`${gained} / 7`)
  })

  it('counts building resources from an exchange, not the ones paid', () => {
    const session = round(player => {
      player.minorPlayed = [PIPE]
      player.occupationPlayed = ['H125_Dockworker']
      player.resources.wood = 3
    })
    const menu = ok(session.takeAnytimeAction(0, 'exchange'))
    if (menu.interaction.stateId !== 'wait') throw new Error('no exchange menu')
    const offer = menu.interaction.request.options!.find(entry => entry.sourceCard === 'H125_Dockworker'
      && entry.effectPreview?.resourcesGained?.stone === 1)!
    ok(session.resolveChoice(0, offer.value))
    expect(session.state.players[0]!.resources).toMatchObject({ wood: 0, stone: 1 })
    expect(tally(session, PIPE)).toBe(1)
  })

  it('does not count wood gained in the returning home phase', () => {
    const session = cardSession({ round: 5 }, player => {
      player.minorPlayed = [PIPE]
      player.occupationPlayed = ['D102_SampleStableMaker']
      player.stableTiles = [{ row: 0, col: 2 }]
      player.resources.food = 10
      player.cardStates = { [PIPE]: { extraData: { workPhaseTally: { round: 5, amounts: { [player.id]: 6 } } } } }
    })
    for (const player of session.state.players) markAllWorkersUsed(session.state, player)
    session.loadState(session.state)
    let response = settle(session, ok(session.performRoundEnd()))
    while (response.interaction.stateId === 'wait' && response.state.round === 5) {
      const { playerIndex, request } = response.interaction
      const next = request.options?.find(entry => entry.value !== '__skip__')
      response = settle(session, ok(request.kind === 'selection'
        ? session.commitSelectionChoice(playerIndex, { positions: [{ row: 0, col: 2 }] })
        : session.resolveChoice(playerIndex, next!.value)))
    }
    expect(response.state.players[0]!.resources.wood).toBe(1)
    expect(response.state.players[0]!.cardStates[PIPE]?.extraData?.workPhaseTally).toEqual({ round: 5, amounts: { p1: 6 } })
    expect(goodsFrom(response, PIPE)).toEqual([])
  })
})

describe('Lumber Pile wood is a standard gain', () => {
  it('triggers Shaving Horse', () => {
    const session = round(player => {
      player.minorHand = [LUMBER]
      player.minorPlayed = [HORSE]
      player.stableTiles = structuredClone(stables)
      player.resources.food = 0
    })
    playLumberPile(session)
    expect(goodsFrom(session.getState(), HORSE)).toEqual([{ food: 3 }])
    expect(session.state.players[0]!.resources).toMatchObject({ wood: 8, food: 3 })
    expect(session.state.players[0]!.stats.resourcesFromCards.wood).toBe(9)
  })
})

describe('Wood Gatherers counts from the hand', () => {
  it('counts the wood paid for a room once', () => {
    const session = round(player => {
      player.occupationPlayed = [GATHERERS]
      Object.assign(player.resources, { wood: 5, reed: 2 })
    })
    turn(session, 0, 'farm-expansion', ...room)
    expect(session.state.players[0]!.rooms).toBe(3)
    expect(tally(session, GATHERERS)).toBe(5)
    expect(goodsFrom(finishRound(session), GATHERERS)).toEqual([{ wood: 2 }])
  })

  it('keeps every player\'s count when the card changes hands', () => {
    const session = round((player, state) => {
      const opponent = state.players[1]!
      opponent.occupationHand = [GATHERERS]
      opponent.minorHand = [MOONSHINE]
      Object.assign(player.resources, { wood: 5, reed: 2 })
    })
    turn(session, 0, 'farm-expansion', ...room)
    turn(session, 1, 'meeting-place', option('actions.improvement.name'), choose('pass'))
    expect(session.state.players[0]!.occupationHand).toContain(GATHERERS)
    expect(tally(session, GATHERERS)).toBe(5)
    turn(session, 0, 'lessons', choose(GATHERERS))
    expect(goodsFrom(finishRound(session), GATHERERS)).toEqual([{ wood: 2 }])
  })

  it('does not credit the new holder with the wood another player paid', () => {
    const session = round((_player, state) => {
      const [, holder, next] = state.players
      holder!.occupationHand = [GATHERERS]
      holder!.minorHand = [MOONSHINE]
      Object.assign(holder!.resources, { wood: 5, reed: 2 })
      Object.assign(next!.resources, { wood: 2, stone: 2 })
    }, { players: 3, reveal: ['major-improvement'] })
    turn(session, 0, 'day-laborer')
    turn(session, 1, 'farm-expansion', ...room)
    turn(session, 2, 'major-improvement', choose('Major_Joinery'))
    turn(session, 0, 'fishing')
    turn(session, 1, 'meeting-place', option('actions.improvement.name'), choose('pass'))
    expect(session.state.players[2]!.occupationHand).toContain(GATHERERS)
    expect([0, 1, 2].map(seat => tally(session, GATHERERS, seat))).toEqual([0, 5, 2])
    for (const seat of [0, 1]) expect(JSON.stringify(seenBy(session, seat))).not.toContain(GATHERERS)
    const played = session.state.round
    turn(session, 2, 'lessons', choose(GATHERERS))
    expect(session.state.players[2]!.occupationPlayed).toContain(GATHERERS)
    expect(session.state.round).toBe(played + 1)
    expect(goodsFrom(session.getState(), GATHERERS)).toEqual([])
  })

  it('lets a player undo a payment that an opponent\'s hand counted', () => {
    const session = round((player, state) => {
      state.players[1]!.occupationHand = [GATHERERS]
      Object.assign(player.resources, { wood: 5, reed: 2 })
    })
    let response = ok(session.takeAction(0, 'farm-expansion'))
    for (const answer of room) {
      if (response.interaction.stateId !== 'wait') throw new Error('no farm expansion prompt')
      response = ok(answer(response.interaction, session))
    }
    expect(tally(session, GATHERERS)).toBe(5)
    ok(session.undoAction())
    expect(tally(session, GATHERERS)).toBe(0)
    expect(session.state.players[0]!.resources).toMatchObject({ wood: 5, reed: 2 })
  })

  it('does not reuse the tally of an earlier round', () => {
    const session = round(player => {
      player.occupationHand = [GATHERERS]
      Object.assign(player.resources, { wood: 5, reed: 2 })
    })
    turn(session, 0, 'farm-expansion', ...room)
    expect(tally(session, GATHERERS)).toBe(5)
    finishRound(session)
    const seat = session.state.currentPlayerIndex
    if (seat === 1) turn(session, 1, 'day-laborer')
    turn(session, 0, 'lessons')
    expect(session.state.players[0]!.occupationPlayed).toContain(GATHERERS)
    expect(goodsFrom(finishRound(session), GATHERERS)).toEqual([])
  })
})

describe('A count kept in hand', () => {
  const buildRoom = (hand: number) => (card: string) => {
    const session = round((player, state) => {
      state.players[hand]!.occupationHand = [card]
      Object.assign(player.resources, { wood: 5, reed: 2 })
    })
    turn(session, 0, 'farm-expansion', ...room)
    turn(session, 1, 'day-laborer')
    return seenBy(session, 1 - hand)
  }
  const buildAnytimeStable = (card: string) => {
    const session = round(player => {
      player.occupationPlayed = [CLEANER]
      player.occupationHand = [card]
      player.resources.wood = 1
    })
    ok(session.takeAnytimeAction(0, 'C94-stable-cleaner-anytime'))
    ok(session.commitSelectionChoice(0, { stables: [{ row: 0, col: 2 }] }))
    turn(session, 0, 'day-laborer')
    return seenBy(session, 1)
  }
  const takeWood = (hand: number) => (card: string) => {
    const session = round((player, state) => {
      state.players[hand]!.minorHand = [card]
      for (const seat of state.players) seat.resources.clay = 1
    })
    turn(session, 0, 'forest')
    turn(session, 1, 'day-laborer')
    return seenBy(session, 1 - hand)
  }
  const exchangeWood = (card: string) => {
    const session = round(player => {
      player.occupationPlayed = ['H125_Dockworker']
      player.minorHand = [card]
      Object.assign(player.resources, { wood: 3, clay: 1 })
    })
    const menu = ok(session.takeAnytimeAction(0, 'exchange'))
    if (menu.interaction.stateId !== 'wait') throw new Error('no exchange menu')
    ok(session.resolveChoice(0, menu.interaction.request.options!.find(entry => entry.sourceCard === 'H125_Dockworker'
      && entry.effectPreview?.resourcesGained?.stone === 1)!.value))
    turn(session, 0, 'day-laborer')
    return seenBy(session, 1)
  }

  it.each([
    ['the holder pays', GATHERERS, 'A132_Publican', buildRoom(0)],
    ['another player pays', GATHERERS, 'A132_Publican', buildRoom(1)],
    ['the holder pays at any time', GATHERERS, 'A132_Publican', buildAnytimeStable],
    ['the holder gains', PIPE, 'A050_MilkJug', takeWood(0)],
    ['another player gains', PIPE, 'A050_MilkJug', takeWood(1)],
    ['the holder exchanges at any time', PIPE, 'A050_MilkJug', exchangeWood],
  ])('leaves nothing for the opponent to notice when %s', (_when, card, other, observe) => {
    expect(observe(card)).toEqual(observe(other))
  })
})

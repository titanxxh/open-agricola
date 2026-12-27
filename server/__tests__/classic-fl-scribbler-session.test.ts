import { afterEach, describe, expect, it } from 'vitest'
import type { GameState } from '../../shared/contract/types'
import { getStoredResource } from '../../shared/cards/helpers/card-storage'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { bonusScore, choose, playImprovement } from './_helpers/card-play-lifecycle'
import { sessionOptions } from './_helpers/card-regression-session'
import { chooseBranch, confirmTurns } from './_helpers/classic-fl'
import { createWorkSession } from './_helpers/session-fixtures'
import { disposeCardSessions, endRound } from './_helpers/single-card-session'
import { buyMinor } from './_helpers/standard-solo-cards'
import { resolveTriggerIfPresent } from './_helpers/trigger-select'
import { turn, wholeRound } from './_helpers/whole-round'

const SCRIBBLER = 'CFL052_Scribbler'
const STOCK_FOOD = 'CFL052_Scribbler:food'
const FURNITURE_MAKER = 'C116_FurnitureMaker'
const OCCUPATIONS = ['A088_HedgeKeeper', 'A090_PlowDriver']
const BASKET_CHAIR = 'C022_BasketChair'
const sessions: GameSession[] = []
afterEach(() => {
  sessions.splice(0).forEach(session => session.dispose())
  disposeCardSessions()
})

function setup(configure?: (state: GameState) => void) {
  const session = createWorkSession({
    options: { playerCount: 3 },
    configure: state => {
      state.players[0]!.occupationPlayed = [SCRIBBLER]
      configure?.(state)
    },
  })
  sessions.push(session)
  return session
}

const stored = (response: SessionResponse) => getStoredResource(response.state.players[0]!, SCRIBBLER, 'food')

function paymentSession(supply = 1) {
  return setup(state => {
    const owner = state.players[0]!
    owner.occupationPlayed.push(FURNITURE_MAKER)
    owner.occupationHand = [...OCCUPATIONS]
    owner.cardStates[SCRIBBLER] = { counters: { food: 2 } }
    owner.resources.food = supply
    owner.resources.wood = 0
  })
}

function payOccupation(session: GameSession, response: SessionResponse, personalFood: number, cardFood: number) {
  const option = sessionOptions(response).find(({ effectPreview }) => effectPreview?.kind === 'payment'
    && (effectPreview.resourcesPaid.food ?? 0) === personalFood
    && (effectPreview.resourcesPaid[STOCK_FOOD] ?? 0) === cardFood)
  expect(option, JSON.stringify(response.interaction)).toBeDefined()
  return resolveTriggerIfPresent(session, choose(session, response, option!.value), FURNITURE_MAKER)
}

describe('CFL052 Scribbler', () => {
  it('gives one food to the opponent and one to the owner before Day Laborer pays out', () => {
    const session = setup()
    confirmTurns(session, session.takeAction(0, 'forest'))
    const before = session.state.players.map(player => player.resources.food)
    const response = confirmTurns(session, session.takeAction(1, 'day-laborer'))
    const [owner, opponent] = response.state.players
    expect(response.state.players.map((player, index) => player.resources.food - before[index]!)).toEqual([1, 3, 0])
    const gains = response.state.events.filter(event => event.type === 'resource.moved' && event.resources.food)
    expect(gains.slice(-3)).toMatchObject([
      { sourceCardId: SCRIBBLER, to: { playerId: opponent!.id }, resources: { food: 1 } },
      { sourceCardId: SCRIBBLER, to: { playerId: owner!.id }, resources: { food: 1 } },
      { from: { kind: 'actionSpace', spaceId: 'day-laborer' }, to: { playerId: opponent!.id }, resources: { food: 2 } },
    ])
    expect(response.state.log).toContainEqual(expect.objectContaining({
      key: 'log.cardEffectGain', params: expect.objectContaining({ cardId: SCRIBBLER, gain: { food: 1 } }),
    }))
  })

  it('counts a Keg Guest using Day Laborer after all ordinary workers have been placed', () => {
    const keg = 'CZ314_Keg'
    const session = setup(state => {
      state.players[0]!.minorHand = [keg]
      state.players[0]!.resources.wood = 1
    })
    confirmTurns(session, buyMinor(session, keg))
    for (const space of ['forest', 'clay-pit', 'reed-bank', 'fishing', 'grove']) {
      confirmTurns(session, session.takeAction(session.state.currentPlayerIndex, space))
    }
    const offer = session.getState()
    const guest = sessionOptions(offer).find(option => option.labelParams?.guestCardId === keg)
    expect(guest, JSON.stringify(offer.interaction)).toBeDefined()
    const targets = choose(session, offer, guest!.value)
    const nextRound = choose(session, targets, 'day-laborer')
    expect(nextRound.state.events).toContainEqual(expect.objectContaining({
      type: 'actionSpace.useStarted', round: 1, spaceId: 'day-laborer', workPhase: true,
      personUse: expect.objectContaining({ workerId: 'guest:1' }),
    }))
    expect(nextRound.state.round).toBe(2)
    expect(stored(nextRound)).toBe(0)
  })

  it('remembers the owner using Day Laborer even after Basket Chair recalls that worker', () => {
    const session = setup(state => {
      state.players[0]!.minorHand = [BASKET_CHAIR]
      state.players[0]!.resources.reed = 1
    })
    const startingFood = session.state.players[0]!.resources.food
    const ownUse = confirmTurns(session, session.takeAction(0, 'day-laborer'))
    expect(ownUse.state.players[0]!.resources.food).toBe(startingFood + 2)
    expect(ownUse.state.events.some(event => event.type === 'resource.moved' && event.sourceCardId === SCRIBBLER)).toBe(false)
    confirmTurns(session, session.takeAction(1, 'forest'))
    confirmTurns(session, session.takeAction(2, 'clay-pit'))
    const recall = playImprovement(session, BASKET_CHAIR, 'meeting-place')
    const recalled = chooseBranch(session, recall)
    expect(recalled.state.actionSpaces.find(space => space.id === 'day-laborer')?.takenBy).toEqual([])
    confirmTurns(session, recalled)
    confirmTurns(session, session.takeAction(1, 'reed-bank'))
    const nextRound = confirmTurns(session, session.takeAction(2, 'grain-seeds'))
    expect(nextRound.state.round).toBe(2)
    expect(stored(nextRound)).toBe(0)

    for (const space of ['forest', 'clay-pit', 'reed-bank', 'fishing', 'grain-seeds', 'grove']) {
      confirmTurns(session, session.takeAction(session.state.currentPlayerIndex, space))
    }
    expect(session.state.round).toBe(3)
    expect(stored(session.getState())).toBe(1)
  })

  it.each([
    { space: 'day-laborer', food: 0 },
    { space: 'fishing', food: 1 },
  ])('adds $food food in the round it is played after an opponent used $space', ({ space, food }) => {
    const session = wholeRound({ round: 5, players: 3 }, (player, state) => {
      for (const seat of state.players) seat.resources.food = 20
      state.players[1]!.occupationHand = [SCRIBBLER]
    })
    turn(session, 0, space)
    turn(session, 1, 'lessons')
    expect(session.state.players[1]!.occupationPlayed).toEqual([SCRIBBLER])
    const { state } = endRound(session)
    expect(state.round).toBe(7)
    expect(getStoredResource(state.players[1]!, SCRIBBLER, 'food')).toBe(food)
  })

  it('quotes both candidates, restores the choice on undoStep, and debits one food for the selected occupation', () => {
    const session = paymentSession()
    const candidates = session.takeAction(0, 'lessons')
    const quotes = structuredClone(sessionOptions(candidates))
    expect(quotes.map(option => option.value)).toEqual(OCCUPATIONS)
    for (const quote of quotes) {
      expect(quote.effectPreview).toMatchObject({
        kind: 'rule',
        description: { parts: expect.arrayContaining([
          expect.objectContaining({ effectPreview: expect.objectContaining({ resourcesPaid: expect.objectContaining({ food: 0, [STOCK_FOOD]: 1 }), sourceCards: [SCRIBBLER] }) }),
          expect.objectContaining({ effectPreview: expect.objectContaining({ resourcesPaid: expect.objectContaining({ food: 1, [STOCK_FOOD]: 0 }) }) }),
        ]) },
      })
    }
    const first = choose(session, candidates, OCCUPATIONS[0]!)
    const firstPrices = sessionOptions(first).map(option => option.effectPreview)
    expect(firstPrices).toHaveLength(2)
    expect(stored(first)).toBe(2)
    const restored = session.undoStep(0)
    expect(restored.ok, restored.error).toBe(true)
    expect(sessionOptions(restored)).toEqual(quotes)
    expect(stored(restored)).toBe(2)
    const second = choose(session, restored, OCCUPATIONS[1]!)
    expect(sessionOptions(second).map(option => option.effectPreview)).toEqual(firstPrices)
    const paid = payOccupation(session, second, 0, 1)
    const owner = paid.state.players[0]!
    expect(owner.occupationPlayed).toEqual([SCRIBBLER, FURNITURE_MAKER, OCCUPATIONS[1]])
    expect(stored(paid)).toBe(1)
    expect(owner.resources).toMatchObject({ food: 1, wood: 1 })
    expect(paid.state.events.filter(event => event.type === 'resource.paid')).toMatchObject([{
      paymentFor: 'occupation', sourceCardId: OCCUPATIONS[1],
      paymentSources: [{ from: { kind: 'card', playerId: owner.id, cardId: SCRIBBLER }, resources: { food: 1 } }],
    }])
  })

  it('cancels the pending occupation payment without spending stored or personal food', () => {
    const session = paymentSession()
    const pending = choose(session, session.takeAction(0, 'lessons'), OCCUPATIONS[0]!)
    expect(sessionOptions(pending)).toHaveLength(2)
    const cancelled = session.undoAction(0)
    expect(cancelled.ok, cancelled.error).toBe(true)
    expect(cancelled.interaction.stateId).toBe('idle')
    expect(stored(cancelled)).toBe(2)
    expect(cancelled.state.players[0]!.occupationHand).toEqual(OCCUPATIONS)
    expect(cancelled.state.players[0]!.resources.food).toBe(1)
    expect(cancelled.state.events.some(event => event.type === 'resource.paid')).toBe(false)
  })

  it.each([[2, 0], [1, 1], [0, 2]])('pays %i personal and %i stored food and gains two wood from Furniture Maker', (personalFood, cardFood) => {
    const session = paymentSession(2)
    const payment = choose(session, session.takeAction(0, 'lessons-3'), OCCUPATIONS[0]!)
    expect(sessionOptions(payment)).toHaveLength(3)
    const paid = payOccupation(session, payment, personalFood, cardFood)
    const owner = paid.state.players[0]!
    expect(stored(paid)).toBe(2 - cardFood)
    expect(owner.resources).toMatchObject({ food: 2 - personalFood, wood: 2 })
    expect(paid.state.events.filter(event => event.type === 'resource.paid')).toMatchObject([{
      actorPlayerId: owner.id, paymentFor: 'occupation', sourceCardId: OCCUPATIONS[0],
      paymentSources: [
        ...(personalFood ? [{ from: { kind: 'player', playerId: owner.id }, resources: { food: personalFood } }] : []),
        ...(cardFood ? [{ from: { kind: 'card', playerId: owner.id, cardId: SCRIBBLER }, resources: { food: cardFood } }] : []),
      ],
    }])
    expect(paid.state.events).toContainEqual(expect.objectContaining({
      type: 'resource.moved', sourceCardId: FURNITURE_MAKER, resources: { wood: 2 },
      to: { kind: 'player', playerId: owner.id },
    }))
    const undone = session.undoAction(0)
    expect(undone.ok, undone.error).toBe(true)
    expect(stored(undone)).toBe(2)
    expect(undone.state.players[0]!.resources).toMatchObject({ wood: 0, food: 2 })
    expect(undone.state.events.some(event => event.type === 'resource.paid')).toBe(false)
  })

  it('admits both occupations when only the food on the card can cover Lessons', () => {
    const session = paymentSession(0)
    const candidates = session.takeAction(0, 'lessons-3')
    expect(candidates.ok, candidates.error).toBe(true)
    const quotes = sessionOptions(candidates)
    expect(quotes.map(option => option.value)).toEqual(OCCUPATIONS)
    for (const quote of quotes) {
      expect(quote.effectPreview).toMatchObject({ kind: 'payment', sourceCards: [SCRIBBLER], resourcesPaid: { food: 0, [STOCK_FOOD]: 2 } })
    }
    const paid = choose(session, candidates, OCCUPATIONS[0]!)
    expect(paid.state.players[0]!.occupationPlayed).toContain(OCCUPATIONS[0])
    expect(stored(paid)).toBe(0)
    expect(paid.state.players[0]!.resources.food).toBe(0)
  })

  it('charges personal food for a minor improvement', () => {
    const minor = 'A049_NestSite'
    const session = setup(state => {
      const owner = state.players[0]!
      owner.minorHand = [minor]
      owner.resources.food = 1
      owner.cardStates[SCRIBBLER] = { counters: { food: 2 } }
    })
    const paid = playImprovement(session, minor, 'meeting-place')
    expect(paid.state.players[0]!.minorPlayed).toContain(minor)
    expect(paid.state.players[0]!.resources.food).toBe(0)
    expect(stored(paid)).toBe(2)
  })

  it('cannot play a minor improvement when its food cost is only available on Scribbler', () => {
    const minor = 'A049_NestSite'
    const session = setup(state => {
      const owner = state.players[0]!
      owner.minorHand = [minor]
      owner.resources.food = 0
      owner.cardStates[SCRIBBLER] = { counters: { food: 2 } }
    })
    const response = session.takeAction(0, 'meeting-place')
    expect(response.ok, response.error).toBe(true)
    expect(response.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
    expect(response.state.players[0]!.minorHand).toContain(minor)
    expect(stored(response)).toBe(2)
  })

  it.each([[3, 0], [4, 1], [5, 1], [6, 2], [7, 2], [8, 3], [9, 3], [10, 4], [11, 4]])(
    'scores %i food on the card as %i bonus points', (food, expected) => {
      const session = setup(state => { state.players[0]!.cardStates[SCRIBBLER] = { counters: { food } } })
      expect(bonusScore(session.getState(), SCRIBBLER)).toBe(expected)
    },
  )
})

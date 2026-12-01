import { afterEach, describe, expect, it } from 'vitest'
import type { CardImpl } from '../../shared/cards/registry'
import { getStoredResource } from '../../shared/cards/helpers/card-storage'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { choose } from './_helpers/card-play-lifecycle'
import { sessionOptions } from './_helpers/card-regression-session'
import { createWorkSession } from './_helpers/session-fixtures'
import { resolveTriggerIfPresent } from './_helpers/trigger-select'

const STOCK = 'Test_StoredFood'
const FOOD = 'Test_StoredFood:food'
const MAKER = 'C116_FurnitureMaker'
const HAND = ['A088_HedgeKeeper', 'CFL036_VegetableSeller']

const storedFood: CardImpl = {
  listeners: [{
    id: 'stored-food-for-occupations',
    cardIds: [STOCK],
    actions: ['occupation'],
    phases: ['computeCosts'],
    handler: ({ player }) => ({
      paymentResourceProviders: [{
        key: FOOD,
        sourceCard: STOCK,
        available: getStoredResource(player, STOCK, 'food'),
        covers: [{ resource: 'food', costAmount: 1, paymentAmount: 1 }],
        consume: { type: 'cardCounter', playerId: player.id, cardId: STOCK, resource: 'food' },
      }],
    }),
  }],
}

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

function setup(personalFood: number) {
  const session = createWorkSession({
    options: { playerCount: 3 },
    cardImpls: { [STOCK]: storedFood },
    configure: state => {
      const owner = state.players[0]!
      owner.minorPlayed = [STOCK]
      owner.occupationPlayed = [MAKER]
      owner.occupationHand = [...HAND]
      owner.cardStates[STOCK] = { counters: { food: 2 } }
      owner.resources.food = personalFood
      owner.resources.wood = 0
    },
  })
  sessions.push(session)
  return session
}

const stored = (r: SessionResponse) => getStoredResource(r.state.players[0]!, STOCK, 'food')
const payments = (r: SessionResponse) => r.state.events.filter(event => event.type === 'resource.paid')

describe('occupation payments from card counters', () => {
  it('quotes both occupations from one stock and pays only once, including Furniture Maker’s gain', () => {
    const session = setup(0)
    const quotes = session.takeAction(0, 'lessons-3')
    const options = sessionOptions(quotes)
    expect(options.map(o => o.value)).toEqual(HAND)
    for (const option of options) {
      expect(option.effectPreview).toMatchObject({ kind: 'payment', sourceCards: [STOCK], resourcesPaid: { [FOOD]: 2 } })
    }
    expect(stored(quotes)).toBe(2)
    const paid = resolveTriggerIfPresent(session, choose(session, quotes, HAND[0]!), MAKER)
    const owner = paid.state.players[0]!
    expect(owner.occupationPlayed).toContain(HAND[0])
    expect(stored(paid)).toBe(0)
    expect(owner.resources).toMatchObject({ food: 0, wood: 2 })
    expect(payments(paid)).toMatchObject([{
      paymentFor: 'occupation', sourceCardId: HAND[0], resources: { [FOOD]: 2 },
      paymentSources: [{ from: { kind: 'card', playerId: owner.id, cardId: STOCK }, resources: { food: 2 } }],
    }])
  })

  it('restores both offers, re-quotes a different occupation, and records a mixed payment', () => {
    const session = setup(1)
    const first = session.takeAction(0, 'lessons-3')
    const original = structuredClone(sessionOptions(first))
    expect(original.map(option => option.value)).toEqual(HAND)
    const menu = choose(session, first, HAND[0]!)
    const prices = sessionOptions(menu).map(o => o.effectPreview)
    expect(prices).toHaveLength(2)
    const restored = session.undoStep(0)
    expect(sessionOptions(restored)).toEqual(original)
    expect(stored(restored)).toBe(2)
    const second = choose(session, restored, HAND[1]!)
    const choices = sessionOptions(second)
    expect(choices.map(o => o.effectPreview)).toEqual(prices)
    const mixed = choices.find(o => o.effectPreview?.kind === 'payment' && o.effectPreview.resourcesPaid.food === 1)
    expect(mixed).toBeDefined()
    const paid = resolveTriggerIfPresent(session, choose(session, second, mixed!.value), MAKER)
    const owner = paid.state.players[0]!
    expect(stored(paid)).toBe(1)
    expect(owner.resources).toMatchObject({ food: 0, wood: 2 })
    expect(payments(paid)).toMatchObject([{
      sourceCardId: HAND[1], resources: { food: 1, [FOOD]: 1 },
      paymentSources: [
        { from: { kind: 'player', playerId: owner.id }, resources: { food: 1 } },
        { from: { kind: 'card', playerId: owner.id, cardId: STOCK }, resources: { food: 1 } },
      ],
    }])
    const undone = session.undoAction(0)
    expect(undone.ok, undone.error).toBe(true)
    expect(stored(undone)).toBe(2)
    expect(undone.state.players[0]!.resources).toMatchObject({ food: 1, wood: 0 })
    expect(payments(undone)).toEqual([])
  })

  it('cancels a pending purchase without paying from either source', () => {
    const session = setup(1)
    const pending = choose(session, session.takeAction(0, 'lessons-3'), HAND[0]!)
    expect(sessionOptions(pending)).toHaveLength(2)
    const canceled = session.undoAction(0)
    expect(canceled.ok, canceled.error).toBe(true)
    expect(canceled.interaction.stateId).toBe('idle')
    expect(stored(canceled)).toBe(2)
    expect(canceled.state.players[0]!.resources).toMatchObject({ food: 1, wood: 0 })
    expect(canceled.state.players[0]!.occupationHand).toEqual(HAND)
    expect(payments(canceled)).toEqual([])
  })
})

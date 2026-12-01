import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { choose, playImprovement } from './_helpers/card-play-lifecycle'
import { assertRejectedUnchanged, assertUndoRestored, getChoiceOptions, undoRuleSnapshot } from './_helpers/session-assertions'
import { createWorkSession } from './_helpers/session-fixtures'

const CARD = 'CFL058_GoldWeigher'
const WELL = 'Major_Well'
const FIREPLACE = 'Major_Fireplace1'
const HONEYMOON = 'CWM090_Honeymoon'
const BRABANT = 'CFL005_Brabant'
const PIGGY_BANK = 'E027_PiggyBank'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

function setup(food: number, configure?: (buyer: PlayerState, state: GameState) => void) {
  const session = createWorkSession({ seed: 5804, options: { playerCount: 4 }, configure: state => {
    state.round = 7
    const [buyer, owner] = state.players
    Object.assign(buyer!.resources, { food, wood: 1, stone: 3, clay: 2 })
    owner!.occupationPlayed = [CARD]
    owner!.resources.food = 0
    configure?.(buyer!, state)
  } })
  sessions.push(session)
  return session
}

function offerCooking(buyer: PlayerState, state: GameState) {
  buyer.improvements = [FIREPLACE]
  state.availableMajorImprovements = state.availableMajorImprovements.filter(id => id !== FIREPLACE)
  buyer.resources.vegetable = 1
  buyer.minorHand = [BRABANT]
}

function transfers(response: SessionResponse) {
  return response.state.events.filter(event => event.type === 'resource.moved' && event.sourceCardId === CARD)
}

describe(CARD, () => {
  it('transfers the last food to the owner before paying for the Well, then undoes both payments', () => {
    const session = setup(1)
    const before = undoRuleSnapshot(session.getState())
    const result = playImprovement(session, WELL)
    const [buyer, owner] = result.state.players
    expect(buyer!.resources).toMatchObject({ food: 0, stone: 0, wood: 0 })
    expect(owner!.resources.food).toBe(1)
    const purchase = result.state.events.filter(event => event.sourceCardId === CARD && event.type === 'resource.moved'
      || event.sourceCardId === WELL && (event.type === 'resource.paid' || event.type === 'card.played'))
    expect(purchase).toMatchObject([
      { type: 'resource.moved', from: { kind: 'player', playerId: buyer!.id }, to: { kind: 'player', playerId: owner!.id }, resources: { food: 1 } },
      { type: 'resource.paid', actorPlayerId: buyer!.id, to: { kind: 'supply' }, resources: { wood: 1, stone: 3 } },
      { type: 'card.played', actorPlayerId: buyer!.id, cardId: WELL },
    ])
    expect(result.state.log).toContainEqual(expect.objectContaining({
      key: 'log.cardEffectGain', playerId: owner!.id,
      params: expect.objectContaining({ cardId: CARD, gain: { food: 1 } }),
    }))
    expect(result.scores[0]!.categories.find(category => category.key === 'cards')?.entries)
      .toContainEqual(expect.objectContaining({ cardId: WELL, score: 4 }))
    assertUndoRestored(before, session.undoAction(0))
  })

  it('collects on a card-granted free major improvement', () => {
    const session = setup(1, buyer => {
      buyer.minorPlayed = [PIGGY_BANK]
      buyer.cardStates[PIGGY_BANK] = { counters: { food: 6 } }
      Object.assign(buyer.resources, { wood: 0, stone: 0 })
    })
    const menu = session.takeAnytimeAction(0, 'E27-piggy-bank-anytime')
    const result = choose(session, menu, WELL)
    expect(result.state.players[0]!.improvements).toContain(WELL)
    expect(result.state.players[0]!.resources.food).toBe(0)
    expect(result.state.players[1]!.resources.food).toBe(1)
    expect(transfers(result)).toHaveLength(1)
  })

  it('collects on a minor with exactly two printed points', () => {
    const minor = 'D045_SheepWell'
    const session = setup(1, buyer => { buyer.minorHand = [minor] })
    const result = playImprovement(session, minor)
    expect(result.state.players[0]!.minorPlayed).toContain(minor)
    expect(result.state.players[0]!.resources).toMatchObject({ stone: 1, food: 0 })
    expect(result.state.players[1]!.resources.food).toBe(1)
  })

  it.each([FIREPLACE, BRABANT])('collects nothing on %s even when the buyer has no food', id => {
    const session = setup(0, buyer => { buyer.minorHand = [BRABANT] })
    const result = playImprovement(session, id)
    expect(result.state.players[1]!.resources.food).toBe(0)
    expect(transfers(result)).toEqual([])
    if (id === BRABANT) {
      expect(result.scores[0]!.categories.find(category => category.key === 'cardBonusVp')?.entries)
        .toContainEqual(expect.objectContaining({ cardId: BRABANT, score: 5 }))
    }
  })

  it('allows the owner to buy the Well with no food', () => {
    const session = setup(0, (buyer, state) => {
      state.players[1]!.occupationPlayed = []
      buyer.occupationPlayed = [CARD]
    })
    const result = playImprovement(session, WELL)
    expect(result.state.players[0]!.improvements).toContain(WELL)
    expect(transfers(result)).toEqual([])
  })

  it('omits the Well when the buyer could cook but has no food yet', () => {
    const session = setup(0, offerCooking)
    const menu = session.takeAction(0, 'major-improvement')
    const ids = getChoiceOptions(menu).map(option => option.value)
    expect(ids).toContain(BRABANT)
    expect(ids).not.toContain(WELL)
    assertRejectedUnchanged(session, () => session.resolveChoice(0, WELL))
  })

  it('lets the buyer cook before taking the improvement action', () => {
    const session = setup(0, offerCooking)
    const exchange = session.takeAnytimeAction(0, 'exchange')
    expect(exchange.ok, exchange.error).toBe(true)
    const recipe = getChoiceOptions(exchange).find(option =>
      option.sourceCard === FIREPLACE && option.effectPreview?.resourcesPaid?.vegetable === 1)
    if (!recipe) throw new Error('Expected a Fireplace vegetable exchange')
    const converted = choose(session, exchange, recipe.value)
    expect(converted.state.players[0]!.resources).toMatchObject({ vegetable: 0, food: 2 })
    const result = playImprovement(session, WELL)
    expect(result.state.players[0]!.resources.food).toBe(1)
    expect(result.state.players[1]!.resources.food).toBe(1)
  })

  it.each([2, 3])('reserves the food separately from Honeymoon’s two-food price with %i food', food => {
    const session = setup(food, buyer => { buyer.minorHand = [HONEYMOON, BRABANT] })
    const menu = session.takeAction(0, 'major-improvement')
    const ids = getChoiceOptions(menu).map(option => option.value)
    expect(ids).toContain(BRABANT)
    if (food === 2) {
      expect(ids).not.toContain(HONEYMOON)
      assertRejectedUnchanged(session, () => session.resolveChoice(0, HONEYMOON))
    } else {
      const result = choose(session, menu, HONEYMOON)
      expect(result.state.players[0]!.resources.food).toBe(0)
      expect(result.state.players[1]!.resources.food).toBe(1)
      expect(result.state.events).toContainEqual(expect.objectContaining({
        type: 'resource.paid', sourceCardId: HONEYMOON, resources: { food: 2 },
      }))
    }
  })
})

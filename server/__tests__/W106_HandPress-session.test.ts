import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { enterHarvestRound, irrigationVariants } from './_helpers/irrigation-fixtures'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import {
  changedGoods, disposeIrrigationSessions, expectOffer, farmer, follow, irrigationGame, restored,
} from './_helpers/irrigation-card-session'
import { feedingOf, offers, ok, pick, skip, turnIntoFood, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W106_HandPress'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W106 Hand Press: %s', (_name, options) => {
  const pantry = (fruit: number, configure: (player: PlayerState) => void = () => {}) => irrigationGame((_state, player) => {
    player.minorPlayed = [CARD_ID]
    player.resources.fruit = fruit
    configure(player)
  }, options)
  const presses = (response: Parameters<typeof offers>[0]) => offers(response).flatMap(({ gained }) => gained ? [gained.cider] : [])

  it.each([
    ['as much fruit as was eaten', 2, 5, [1, 2]],
    ['no more than the fruit that is left', 2, 3, [1]],
  ])('positive: presses %s', (_case, eaten, fruit, amounts) => {
    const session = pantry(fruit)
    const gained = changedGoods(session)
    const offered = turnIntoFood(session, { fruit: eaten })
    expectOffer(offered, CARD_ID)
    expect(presses(offered)).toEqual(amounts)
    const copy = restored(session)
    const most = amounts.at(-1)!
    for (const entry of [session, copy]) expect(pick(entry, entry.getState(), { gained: { cider: most } }).interaction.stateId).toBe('idle')
    expect(gained()).toEqual({ fruit: -eaten - most, food: eaten, cider: most })
    expect(farmer(copy).resources).toEqual(farmer(session).resources)
  })

  it('positive: answers fruit eaten in the feeding phase', () => {
    const session = irrigationGame((state, player) => {
      player.minorPlayed = [CARD_ID]
      Object.assign(player.resources, { food: 2, fruit: 3 })
      enterHarvestRound(state)
    }, options)
    const { request } = waiting(feedingOf(session))
    if (request.kind !== 'feed') throw new Error(request.kind)
    const fruit = request.exchangeCatalog!.find(({ from, to }) => from.fruit === 1 && to.food === 1)!
    const offered = ok(session.resolveChoice(0, 'confirm', { selections: [{ sourceId: fruit.sourceId, exchangeIndex: fruit.exchangeIndex, count: 2 }] }))
    expectOffer(offered, CARD_ID)
    pick(session, offered, { gained: { cider: 1 } })
    expect(farmer(session).resources).toMatchObject({ food: 0, fruit: 0, cider: 2 })
  })

  it('negative: nothing without more fruit, when declined, for other goods or for pressed fruit', () => {
    expect(turnIntoFood(pantry(2), { fruit: 2 }).interaction.stateId).toBe('idle')
    const declined = pantry(2)
    const gained = changedGoods(declined)
    expect(skip(declined, turnIntoFood(declined, { fruit: 1 })).interaction.stateId).toBe('idle')
    expect(gained()).toEqual({ fruit: -1, food: 1 })
    expect(turnIntoFood(pantry(2, player => { player.resources.grain = 1 }), { grain: 1 }).interaction.stateId).toBe('idle')
    const press = irrigationGame((state, player) => {
      revealRoundSpaces(state, 'fruit-utilization')
      player.minorPlayed = [CARD_ID]
      player.improvements = ['Major_Fireplace1']
      player.resources.fruit = 2
    }, options)
    expect(JSON.stringify(pick(press, follow(press, press.takeAction(0, 'fruit-utilization'), 'press-fruit'), { gained: { cider: 1 } }).interaction)).not.toContain(CARD_ID)
  })
})

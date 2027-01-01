import { afterEach, describe, expect, it } from 'vitest'
import { getCanalEdgesInReach } from '../../shared/domain/canals'
import { irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'
import {
  canPlayFromHand, changedGoods, disposeIrrigationSessions, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame,
} from './_helpers/irrigation-card-session'
import { accept, offers, ok, pick, skip, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W114_FarmHands'
const CANALS = ['H-1-4', 'H-1-3', 'H-1-2', 'H-1-1', 'V-0-4']
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W114 Farm Hands: %s', (_name, options) => {
  const shop = (food = 3, canals: 'none' | 'all but one' | 'all' = 'none', played: string[] = []) => irrigationGame((_state, player) => {
    player.minorPlayed = played
    player.minorHand = [CARD_ID, '__test_placeholder__']
    player.resources.food = food
    if (canals !== 'none') player.canals = getCanalEdgesInReach(player, 40)
    if (canals === 'all but one') player.canals!.pop()
  }, options)

  it.each([[1, 2], [2, 3], [3, 4]])('positive: %i food pays for up to %i canals', (food, max) => {
    const session = shop()
    expectSameAfterUndoAndRestore(session, () => playFromHand(session, CARD_ID), (entry, offered) => {
      expect(offers(offered).map(({ paid }) => paid?.food)).toEqual([1, 2, 3])
      expect(waiting(accept(entry, pick(entry, offered, { paid: { food } }))).request).toMatchObject({ farm: { farmType: 'canal', maxSelections: max } })
      expect(entry.commitSelectionChoice(0, { edges: CANALS.slice(0, max + 1) }).ok).toBe(false)
      expectTurnEnd(entry.commitSelectionChoice(0, { edges: CANALS.slice(0, max) }))
      expect(farmer(entry)).toMatchObject({ canals: CANALS.slice(0, max), resources: { food: 3 - food } })
      expect(farmer(entry, 1).minorHand).toContain(CARD_ID)
    })
  })

  it('positive: the food is the cost, the canals are optional', () => {
    const session = shop()
    const gained = changedGoods(session)
    expectTurnEnd(skip(session, pick(session, playFromHand(session, CARD_ID), { paid: { food: 1 } })))
    expect(gained()).toEqual({ food: -1 })
    expect(farmer(session).canals).toEqual([])
  })

  it('positive: a discount on the food costs of minor improvements applies', () => {
    const session = shop(3, 'none', ['F048_GoldenRose'])
    const offered = playFromHand(session, CARD_ID)
    expect(offers(offered).map(({ paid }) => paid?.food)).toEqual([0, 0, 1])
    expect(waiting(accept(session, pick(session, offered, { paid: { food: 1 } }))).request).toMatchObject({ farm: { maxSelections: 4 } })
    expect(farmer(session).resources.food).toBe(2)

    const limits = [0, 1].map(index => {
      const poor = shop(0, 'none', ['F048_GoldenRose'])
      const choices = offers(playFromHand(poor, CARD_ID))
      expect(choices.map(({ paid }) => paid?.food)).toEqual([0, 0])
      return waiting(accept(poor, ok(poor.resolveChoice(0, choices[index]!.value)))).request.farm?.maxSelections
    })
    expect(limits.toSorted()).toEqual([2, 3])
  })

  it('negative: cannot be played without food', () => {
    expect(canPlayFromHand(shop(0), CARD_ID)).toBe(false)
    expect(canPlayFromHand(shop(1), CARD_ID)).toBe(true)
  })

  it('negative: offers no higher payment that builds no further canal', () => {
    const last = shop(3, 'all but one')
    const canals = farmer(last).canals!.length
    expect(waiting(accept(last, playFromHand(last, CARD_ID))).request).toMatchObject({ farm: { maxSelections: 1 } })
    const edge = getCanalEdgesInReach(farmer(last), 1).slice(0, 1)
    expectTurnEnd(last.commitSelectionChoice(0, { edges: edge }))
    expect(farmer(last)).toMatchObject({ resources: { food: 2 } })
    expect(farmer(last).canals).toHaveLength(canals + 1)

    const full = shop(3, 'all')
    expectTurnEnd(playFromHand(full, CARD_ID))
    expect(farmer(full).resources.food).toBe(2)
  })
})

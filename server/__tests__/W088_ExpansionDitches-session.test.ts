import { afterEach, describe, expect, it } from 'vitest'
import { CANAL_SUPPLY } from '../../shared/contract/irrigation'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { getCanalEdgesInReach } from '../../shared/domain/canals'
import { prepareCanalInterruption, usePenultimateCanal } from './_helpers/interrupt-canal-payment'
import { irrigationVariants } from './_helpers/irrigation-fixtures'
import {
  canPlayFromHand, disposeIrrigationSessions, expectOffer, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame, restored,
} from './_helpers/irrigation-card-session'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import { accept, ok, skip, turnIntoFood, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W088_ExpansionDitches'
const EDGES = ['H-1-4', 'H-1-3', 'H-1-2']
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W088 Expansion Ditches: %s', (_name, options) => {
  const farm = (food: number, configure: (state: GameState, player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    revealRoundSpaces(state, 'vegetable-seeds')
    player.minorPlayed = [CARD_ID]
    player.resources.food = food
    configure(state, player)
  }, options)

  it.each([['grain', 1], ['vegetable', 2]] as const)('positive: %s seeds offers only the full price and count', (crop, count) => {
    const session = farm(3)
    expectSameAfterUndoAndRestore(session, () => session.takeAction(0, crop + '-seeds'), (entry, offered) => {
      expectOffer(offered, CARD_ID)
      const build = accept(entry, offered)
      expect(waiting(build).request).toMatchObject({ farm: { farmType: 'canal', minSelections: count, maxSelections: count } })
      for (const size of [count - 1, count + 1]) {
        expect(entry.commitSelectionChoice(0, { edges: EDGES.slice(0, size) }).ok).toBe(false)
        expect(farmer(entry)).toMatchObject({ canals: [], resources: { food: 3 - count } })
      }
      const edges = EDGES.slice(0, count)
      expectTurnEnd(entry.commitSelectionChoice(0, { edges }))
      expect(farmer(entry)).toMatchObject({ canals: edges, resources: { [crop]: 1, food: 3 - count, wood: 0 } })
      expect(entry.state.events.filter(event => event.type === 'farm.canalsBuilt')).toMatchObject([{ edges, sourceCardId: CARD_ID }])
      expect(entry.state.events.filter(event => event.type === 'resource.paid')).toMatchObject([{ resources: { food: count } }])
    })
  })

  it('does not use an Irrigation material substitution to cover a missing food', () => {
    const session = farm(1, (_state, player) => {
      player.minorPlayed.push('W093_SolidSubstitute')
      Object.assign(player.resources, { wood: 2, reed: 2, stone: 2 })
    })
    expectTurnEnd(session.takeAction(0, 'vegetable-seeds'))
    expect(farmer(session)).toMatchObject({ canals: [], resources: { food: 1, wood: 2, reed: 2, stone: 2, vegetable: 1 } })
  })

  it('disables a stale offer after discarding food and reopens it when the fee is available', () => {
    const session = farm(2, (_state, player) => { player.resources.fruit = 1 })
    const menu = ok(session.takeAction(0, 'vegetable-seeds'))
    const offered = waiting(menu).request.options!.find(option => option.sourceCard === CARD_ID)!
    expectOffer(menu, CARD_ID)
    ok(session.takeAnytimeAction(0, 'discard-goods'))
    const discarded = ok(session.commitSelectionChoice(0, { resourceCounts: { food: 1 } }))
    const enabled = waiting(discarded).request.options?.filter(option => !option.disabled).map(option => option.value)
    const stale = session.resolveChoice(0, offered.value)
    expect(enabled).toEqual(['__skip__'])
    expect(stale.ok).toBe(false)
    expect(waiting(stale).request.kind).toBe('choice')
    expect(farmer(session)).toMatchObject({ canals: [], resources: { food: 1 } })
    const copy = restored(session)
    const refreshed = turnIntoFood(copy, { fruit: 1 })
    expectOffer(refreshed, CARD_ID)
    accept(copy, refreshed)
    expectTurnEnd(copy.commitSelectionChoice(0, { edges: EDGES.slice(0, 2) }))
    expect(farmer(copy).resources).toMatchObject({ food: 0, fruit: 0, vegetable: 1 })
    ok(session.undoAction(0))
    expect(farmer(session)).toMatchObject({ canals: [], resources: { food: 2 } })
  })

  it('rejects a two-canal fee after an anytime action leaves only one canal', () => {
    const session = farm(2, state => {
      for (const player of state.players) player.canals = getCanalEdgesInReach(player, 40).slice(0, 29)
    })
    prepareCanalInterruption(session)
    const menu = ok(session.takeAction(0, 'vegetable-seeds'))
    const offer = waiting(menu).request.options!.find(option => option.sourceCard === CARD_ID)!
    const refreshed = usePenultimateCanal(session)
    expect(waiting(refreshed).request.options?.filter(option => !option.disabled).map(option => option.value)).toEqual(['__skip__'])
    expect(session.resolveChoice(0, offer.value).ok).toBe(false)
    expect(farmer(session).resources.food).toBe(2)
    expectTurnEnd(skip(session, refreshed))
    expect(farmer(session).resources).toMatchObject({ food: 2, vegetable: 1 })
  })

  it('negative: no offer without the full fee or enough canals in supply or space on the farm', () => {
    expectTurnEnd(farm(0).takeAction(0, 'grain-seeds'))
    expectTurnEnd(farm(1).takeAction(0, 'vegetable-seeds'))
    const supply = farm(2, (state, player) => {
      player.canals = getCanalEdgesInReach(player, 40).slice(0, 30)
      const other = state.players[1]!
      other.canals = getCanalEdgesInReach(other, 40).slice(0, CANAL_SUPPLY - player.canals.length - 1)
    })
    const limited = farm(2, (_state, player) => { player.canals = getCanalEdgesInReach(player, 40).slice(0, -1) })
    for (const entry of [supply, limited]) {
      const before = [...farmer(entry).canals!]
      expectTurnEnd(entry.takeAction(0, 'vegetable-seeds'))
      expect(farmer(entry)).toMatchObject({ canals: before, resources: { food: 2, vegetable: 1 } })
    }
  })

  it('negative: declining, another player and other spaces do not build or pay', () => {
    const session = farm(2)
    expectTurnEnd(skip(session, ok(session.takeAction(0, 'vegetable-seeds'))))
    expect(farmer(session)).toMatchObject({ canals: [], resources: { food: 2, vegetable: 1 } })
    expectTurnEnd(farm(2, state => { state.currentPlayerIndex = 1 }).takeAction(1, 'grain-seeds'))
    expectTurnEnd(farm(2).takeAction(0, 'day-laborer'))
  })

  it('requires two field tiles', () => {
    const hand = (count: number) => farm(1, (_state, player) => {
      player.minorPlayed = []
      player.minorHand = [CARD_ID, '__test_placeholder__']
      player.fields = Array.from({ length: count }, (_, index) => ({ row: 0, col: index + 1, stacks: [] }))
    })
    expect(canPlayFromHand(hand(1), CARD_ID)).toBe(false)
    expect(canPlayFromHand(hand(2), CARD_ID)).toBe(true)
  })
})

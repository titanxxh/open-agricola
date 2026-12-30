import { describe, expect, it } from 'vitest'
import { isMinorImprovementPlayable } from '../../actions/helpers/improvement-helpers'
import { installOfficialCardRegistry } from '../../cards/__tests__/card-environment'
import { allMinorImprovementCards, allOccupationCards } from '../../cards/catalog'
import { ALL_CARD_IMPLS } from '../../cards/register-all'
import { createInitialState, type InitialStateOptions } from '../state-bootstrap'

installOfficialCardRegistry()

const wCards = allMinorImprovementCards.filter(card => card.deck === 'W')
const wIds = new Set(wCards.map(card => card.id))

describe('W deck of Irrigation', () => {
  it('lists W015–W134 as Irrigation minors and marks exactly those without an impl as unimplemented', () => {
    expect(wCards.map(card => card.number).sort((a, b) => a - b)).toEqual(Array.from({ length: 120 }, (_, index) => index + 15))
    expect(allOccupationCards.filter(card => card.deck === 'W')).toEqual([])
    expect(wCards.filter(card => !card.requiresIrrigation).map(card => card.id)).toEqual([])
    expect(wCards.filter(card => (card.implemented === false) === (card.id in ALL_CARD_IMPLS)).map(card => card.id)).toEqual([])
  })

  it.each<[string, InitialStateOptions]>([
    ['the base game', {}],
    ['a game that names the deck', { deckIds: ['A', 'W'], enableIrrigation: true }],
    ['Irrigation alone', { enableIrrigation: true }],
    ['Irrigation with Farmers of the Moor', { enableIrrigation: true, enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true }],
  ])('is neither dealt nor drawn yet in %s', (_name, options) => {
    const state = createInitialState(42, { playerCount: 4, ...options })
    const minors = [...state.players.flatMap(player => player.minorHand), ...state.ordinaryCardDecks.minor]
    expect(minors.length).toBeGreaterThan(28)
    expect(minors.filter(id => wIds.has(id))).toEqual([])
  })

  it.each([
    [3, [], true],
    [0, ['Major_Fireplace1'], true],
    [2, [], false],
  ])('W080_FeastOven costs 3 clay or a Fireplace: %i clay and %j', (clay, improvements, playable) => {
    const state = createInitialState(42, { playerCount: 2, enableIrrigation: true })
    const player = state.players[0]!
    Object.assign(player, { minorHand: ['W080_FeastOven'], improvements })
    player.resources.clay = clay
    expect(isMinorImprovementPlayable(state, player, 'W080_FeastOven')).toBe(playable)
  })
})

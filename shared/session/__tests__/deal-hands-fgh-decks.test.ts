import { describe, expect, it } from 'vitest'
import { allMinorImprovementCards, allOccupationCards } from '../../cards/catalog'
import { ALL_CARD_IMPLS } from '../../cards/register-all'
import { FGH_DECKS_ENABLED, isFghDeck } from '../../contract/fgh-decks'
import { dealHands } from '../state-bootstrap'

const deckOf = (id: string) => [...allMinorImprovementCards, ...allOccupationCards].find((card) => card.id === id)?.deck

describe('F/G/H decks behind the switch', () => {
  it('lists all 504 F/G/H cards and marks exactly those without an impl as unimplemented', () => {
    const fgh = [...allMinorImprovementCards, ...allOccupationCards].filter((card) => isFghDeck(card.deck))
    expect(fgh).toHaveLength(504)
    expect(fgh.filter((card) => (card.implemented === false) === (card.id in ALL_CARD_IMPLS)).map((card) => card.id)).toEqual([])
  })

  it('deals F/G/H cards only when the switch is on, and then only implemented ones', () => {
    const { minorHands, occupationHands } = dealHands(4, 'fgh-unimplemented', [], [], ['A', 'F', 'G', 'H'])
    const dealt = [...minorHands.flat(), ...occupationHands.flat()]
    expect(dealt).toHaveLength(56)
    const fghDealt = dealt.filter((id) => isFghDeck(deckOf(id) ?? ''))
    if (!FGH_DECKS_ENABLED) expect(fghDealt).toEqual([])
    expect(fghDealt.filter((id) => !(id in ALL_CARD_IMPLS))).toEqual([])
  })

  it.runIf(FGH_DECKS_ENABLED)('fills two-player hands from the implemented F/G/H cards alone', () => {
    const { minorHands, occupationHands } = dealHands(2, 'fgh-only', [], [], ['F', 'G', 'H'])
    const dealt = [...minorHands.flat(), ...occupationHands.flat()]
    expect(dealt).toHaveLength(28)
    expect(dealt.filter((id) => !isFghDeck(deckOf(id) ?? '') || !(id in ALL_CARD_IMPLS))).toEqual([])
  })
})

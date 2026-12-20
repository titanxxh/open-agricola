import { describe, expect, it } from 'vitest'
import { allMinorImprovementCards, allOccupationCards } from '../../cards/catalog'
import { isFghDeck } from '../../contract/fgh-decks'
import { dealHands } from '../state-bootstrap'

const deckOf = (id: string) => [...allMinorImprovementCards, ...allOccupationCards].find((card) => card.id === id)?.deck

describe('F/G/H decks while their switch is off', () => {
  it('lists all 504 F/G/H cards as unimplemented definitions', () => {
    const fgh = [...allMinorImprovementCards, ...allOccupationCards].filter((card) => isFghDeck(card.deck))
    expect(fgh).toHaveLength(504)
    expect(fgh.every((card) => card.implemented === false)).toBe(true)
  })

  it('never deals F/G/H cards, even when a sandbox asks only for those decks', () => {
    const { minorHands, occupationHands } = dealHands(4, 'fgh-off', [], [], ['F', 'G', 'H'])
    const dealt = [...minorHands.flat(), ...occupationHands.flat()]
    expect(dealt).toHaveLength(56)
    expect(dealt.map((id) => deckOf(id)).filter((deck) => deck && isFghDeck(deck))).toEqual([])
  })
})

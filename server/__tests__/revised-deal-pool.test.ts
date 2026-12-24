import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { GameState } from '../../shared/contract/types'
import { revisedCardsNeeded } from '../../shared/contract/card-edition'
import { cardIdsInDraft } from '../../shared/draft/draft-manager'
import { withPinnedFghPool } from './_helpers/fgh-pool'

const exposeFghDecks = async () => {
  vi.resetModules()
  vi.doMock('../../shared/contract/fgh-decks', async importOriginal => {
    const actual = await importOriginal<typeof import('../../shared/contract/fgh-decks')>()
    return { ...actual, FGH_DECKS_ENABLED: true, exposedRevisedDeckIds: () => [...actual.baseRevisedDeckIds, ...actual.fghDeckIds] }
  })
  vi.doMock('../../shared/cards/catalog', async importOriginal =>
    withPinnedFghPool(await importOriginal<typeof import('../../shared/cards/catalog')>()))
  return {
    ...await import('../../shared/cards/catalog'),
    ...await import('../../shared/cards/player-count-filter'),
    ...await import('../../shared/session/card-pool-insufficient-error'),
    ...await import('../../shared/session/revised-deal-pool'),
    ...await import('../../shared/session/state-bootstrap'),
  }
}
let fgh: Awaited<ReturnType<typeof exposeFghDecks>>
beforeAll(async () => { fgh = await exposeFghDecks() })

const eligible = (decks: string[], playerCount: number) => ({
  occupation: fgh.implementedOccupationCards.filter(card => decks.includes(card.deck) && fgh.cardAllowedForPlayerCount(card.players, playerCount)).length,
  minor: fgh.implementedMinorImprovementCards.filter(card => decks.includes(card.deck) && fgh.cardAllowedForPlayerCount(card.players, playerCount)).length,
})
const deckOf = (id: string) => [...fgh.implementedOccupationCards, ...fgh.implementedMinorImprovementCards].find(card => card.id === id)?.deck
const cardsOf = (state: GameState) => [
  ...state.players.flatMap(player => [...player.occupationHand, ...player.minorHand]),
  ...state.ordinaryCardDecks.occupation,
  ...state.ordinaryCardDecks.minor,
]

describe('revised deck choice', () => {
  it('keeps only exposed decks in canonical order and treats every deck as the default', () => {
    expect(fgh.normalizeRevisedDeckIds([' g', 'a', 'Q', 7, 'A'])).toEqual(['A', 'G'])
    expect(fgh.chosenRevisedDeckIds([' g', 'a'])).toEqual(['A', 'G'])
    expect(fgh.chosenRevisedDeckIds(['Q'])).toBeUndefined()
    expect(fgh.chosenRevisedDeckIds(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'])).toBeUndefined()
  })

  it('needs a full hand of each type per seat, the draft packet, the Moor deal or the solo selection', () => {
    expect(revisedCardsNeeded({ playerCount: 2 })).toEqual({ occupation: 14, minor: 14 })
    expect(revisedCardsNeeded({ playerCount: 4, draftMode: 'simultaneous', draftPoolSize: 9 })).toEqual({ occupation: 36, minor: 36 })
    expect(revisedCardsNeeded({ playerCount: 3, draftMode: 'simultaneous', draftPoolSize: 10, enableFarmersOfTheMoor: true }))
      .toEqual({ occupation: 21, minor: 9 })
    expect(revisedCardsNeeded({ playerCount: 4, enableFarmersOfTheMoor: true })).toEqual({ occupation: 28, minor: 12 })
    expect(revisedCardsNeeded({ playerCount: 1 })).toEqual({ occupation: 7, minor: 7 })
    expect(revisedCardsNeeded({ playerCount: 1, soloHandMode: 'choose-7' })).toEqual({ occupation: 10, minor: 10 })
    expect(revisedCardsNeeded({ playerCount: 1, soloHandMode: 'choose-7', enableFarmersOfTheMoor: true })).toEqual({ occupation: 10, minor: 4 })
    expect(revisedCardsNeeded({ playerCount: 1, enableFarmersOfTheMoor: true })).toEqual({ occupation: 7, minor: 3 })
  })

  it('counts implemented cards the player count allows, plus extra cards, against the need', () => {
    expect(fgh.getRevisedDealShortfall({ playerCount: 2 })).toBeNull()
    expect(fgh.getRevisedDealShortfall({ playerCount: 2, deckIds: ['f'] })).toEqual({
      code: 'revised_pool_insufficient', playerCount: 2, deckIds: ['F'],
      needed: { occupation: 14, minor: 14 }, eligible: eligible(['F'], 2),
    })
    expect(eligible(['F'], 2).occupation).toBeLessThan(eligible(['F'], 6).occupation)
    expect(fgh.getRevisedDealShortfall({ playerCount: 2, deckIds: ['F', 'G'] })).toBeNull()
    expect(fgh.getRevisedDealShortfall({ playerCount: 3, deckIds: ['F', 'G'], draftMode: 'simultaneous', draftPoolSize: 10 }))
      .toMatchObject({ needed: { occupation: 30, minor: 30 }, eligible: eligible(['F', 'G'], 3) })
    const extraOccupations = fgh.implementedOccupationCards.filter(card => card.deck === 'G' && fgh.cardAllowedForPlayerCount(card.players, 2)).map(card => card.id)
    expect(fgh.getRevisedDealShortfall({ playerCount: 2, deckIds: ['F'], extraOccupationIds: extraOccupations })).toBeNull()
    expect(fgh.getRevisedDealShortfall({ playerCount: 2, deckIds: ['F'], cardEdition: 'classic' })).toBeNull()
  })

  it('refuses to deal short hands instead of shrinking them', () => {
    const error = (() => { try { fgh.dealHands(2, 'short', [], [], ['F']) } catch (caught) { return caught } })()
    expect(error).toBeInstanceOf(fgh.CardPoolInsufficientError)
    expect(error).toMatchObject({ code: 'revised_pool_insufficient', shortfall: { deckIds: ['F'], needed: { occupation: 14 } } })
    expect(String(error)).toMatch(/Decks F cannot fill 2 hands: need 14 occupations/)
    expect(fgh.dealHands(2, 'deck-only', [], [], ['F'], 0).occupationDeck).toHaveLength(eligible(['F'], 2).occupation)
    expect(() => fgh.createInitialState(1, { playerCount: 2, deckIds: ['F'] })).toThrow(fgh.CardPoolInsufficientError)
    expect(() => fgh.createInitialState(1, { playerCount: 1, soloHandMode: 'choose-7', deckIds: ['F'] })).toThrow(fgh.CardPoolInsufficientError)
  })

  it('deals Farmers of the Moor from a pool that fills three ordinary minors per seat', () => {
    const occupations = (playerCount: number) => fgh.implementedOccupationCards
      .filter(card => card.deck === 'E' && fgh.cardAllowedForPlayerCount(card.players, playerCount)).map(card => card.id)
    const moor = { deckIds: ['H'], enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true }
    expect(eligible(['H'], 4).minor).toBeLessThan(28)
    for (const draft of [{}, { draftMode: 'simultaneous' as const, draftPoolSize: 7 }]) {
      const state = fgh.createInitialState(7, { ...moor, ...draft, playerCount: 4, extraOccupationIds: occupations(4) })
      const minors = [...state.players.flatMap(player => player.minorHand), ...cardIdsInDraft(state.draft ?? null).minor]
      expect(minors.filter(id => deckOf(id) === 'H').length).toBe(12)
    }
    expect(eligible(['H'], 5).minor).toBeLessThan(15)
    expect(() => fgh.createInitialState(7, { ...moor, playerCount: 5, extraOccupationIds: occupations(5) }))
      .toThrow(fgh.CardPoolInsufficientError)
  })

  it('records a non-default choice in the state, deals only from it, and rebuilds a legacy deck from it', () => {
    expect(fgh.createInitialState(1872, { playerCount: 2 })).not.toHaveProperty('deckIds')
    expect(fgh.createInitialState(1872, { playerCount: 2, deckIds: ['H', 'G', 'F', 'E', 'D', 'C', 'B', 'A'] })).not.toHaveProperty('deckIds')

    const created = fgh.createInitialState(1872, { playerCount: 2, deckIds: ['g', 'F'] })
    expect(created.deckIds).toEqual(['F', 'G'])
    expect(new Set(cardsOf(created).map(deckOf))).toEqual(new Set(['F', 'G']))

    const legacy = JSON.parse(JSON.stringify(created)) as GameState
    delete (legacy as Partial<GameState>).ordinaryCardDecks
    const rebuilt = fgh.normalizeState(legacy)
    expect(rebuilt.deckIds).toEqual(['F', 'G'])
    expect(new Set(rebuilt.ordinaryCardDecks.occupation)).toEqual(new Set(created.ordinaryCardDecks.occupation))
    expect(new Set(rebuilt.ordinaryCardDecks.minor)).toEqual(new Set(created.ordinaryCardDecks.minor))
  })
})

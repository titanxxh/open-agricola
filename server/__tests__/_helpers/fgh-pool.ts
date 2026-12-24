import { cardAllowedForPlayerCount } from '../../../shared/cards/player-count-filter'

const CARDS_PER_TYPE = 14
const TWO_PLAYER_OCCUPATIONS: Record<string, number> = { F: 7, G: 13, H: 8 }

type PoolCard = { deck: string; players?: string }

const pinDecks = <T extends PoolCard>(cards: readonly T[], pin: (deckCards: T[], deck: string) => T[]): T[] => [
  ...cards.filter(card => !(card.deck in TWO_PLAYER_OCCUPATIONS)),
  ...Object.keys(TWO_PLAYER_OCCUPATIONS).flatMap(deck => pin(cards.filter(card => card.deck === deck), deck)),
]

export const withPinnedFghPool = <T extends {
  implementedMinorImprovementCards: readonly PoolCard[]
  implementedOccupationCards: readonly PoolCard[]
}>(catalog: T): T => ({
  ...catalog,
  implementedMinorImprovementCards: pinDecks(catalog.implementedMinorImprovementCards, cards => cards.slice(0, CARDS_PER_TYPE)),
  implementedOccupationCards: pinDecks(catalog.implementedOccupationCards, (cards, deck) => {
    const twoPlayer = cards.filter(card => cardAllowedForPlayerCount(card.players, 2))
    const largerTables = cards.filter(card => !cardAllowedForPlayerCount(card.players, 2))
    const count = TWO_PLAYER_OCCUPATIONS[deck]!
    return [...twoPlayer.slice(0, count), ...largerTables.slice(0, CARDS_PER_TYPE - count)]
  }),
})
